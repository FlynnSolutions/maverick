import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { REPLY_FORMAT_ARGS } from "./reply-format.ts";

const run = promisify(execFile);

/** The root of the checkout a directory is in: for a worktree, the worktree, not the main checkout. */
export const toplevelOf = async (dir: string): Promise<string> => {
  const { stdout } = await run("git", ["-C", dir, "rev-parse", "--show-toplevel"]);
  return stdout.trim();
};

export const repoRootOf = (filePath: string): Promise<string> => toplevelOf(dirname(filePath));

/** The repository's own `.git`, absolute: for a worktree, the main checkout's, which its worktrees share. */
export const commonDirOf = async (dir: string): Promise<string> => {
  const { stdout } = await run("git", ["-C", dir, "rev-parse", "--path-format=absolute", "--git-common-dir"]);
  return stdout.trim();
};

/** Whether `path` is `parent` or inside it. The one spelling of a prefix test, so `src/a.tsx` is never under `src/a.ts`. */
export const underPath = (path: string, parent: string): boolean => path === parent || path.startsWith(`${parent}/`);

/**
 * Refuse unless the checkout at `worktree` exists, is its own checkout (not a plain folder
 * inside another one), and has `branch` out. The precondition of every write that may only
 * land on a mission branch (M8): the ledger, the milestone merge.
 */
export const assertCheckedOut = async (worktree: string, branch: string): Promise<string> => {
  const [top, current] = await Promise.all([toplevelOf(worktree), currentBranch(worktree)]);
  if (current !== branch) throw new Error(`${worktree} has ${current || "a detached HEAD"} checked out, not ${branch}`);
  return top;
};

/**
 * Stage exactly this file and commit it. Every console edit commits immediately so other
 * sessions see it on their next read (Cory, 2026-09-14). Never `git add -A`.
 */
/** The uncommitted change to one file, as `git diff` prints it; empty when the file is clean or untracked. */
export const uncommittedDiff = async (filePath: string): Promise<string> => {
  const root = await repoRootOf(filePath);
  const { stdout } = await run("git", ["-C", root, "diff", "--", filePath]);
  return stdout;
};

export const commitFile = async (filePath: string, message: string): Promise<string> => {
  const root = await repoRootOf(filePath);
  // A no-op edit (an item dropped back where it was) must not try to commit nothing. Status
  // rather than diff, so a file written for the first time (a mission's ledger) counts as a change.
  const { stdout: status } = await run("git", ["-C", root, "status", "--porcelain", "--", filePath]);
  if (!status.trim()) return "no change";
  await run("git", ["-C", root, "add", "--", filePath]);
  await run("git", ["-C", root, "commit", "-q", "-m", message, "--", filePath]);
  const { stdout: sha } = await run("git", ["-C", root, "rev-parse", "--short", "HEAD"]);
  return sha.trim();
};

const isGitRepo = async (dir: string): Promise<boolean> => {
  try {
    return (await stat(join(dir, ".git"))).isDirectory() || (await stat(join(dir, ".git"))).isFile();
  } catch {
    return false;
  }
};

/** The project directory itself if it is a repo, plus any immediate child repos (a multi-repo project like Realtime). */
export const reposUnder = async (projectPath: string): Promise<Array<{ label: string; path: string }>> => {
  const found: Array<{ label: string; path: string }> = [];
  if (await isGitRepo(projectPath)) found.push({ label: "root", path: projectPath });
  const entries = await readdir(projectPath, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "worktrees") continue;
    const child = join(projectPath, entry.name);
    if (await isGitRepo(child)) found.push({ label: entry.name, path: child });
  }
  return found;
};

export const worktrees = async (repoPath: string): Promise<Array<{ path: string; branch: string; head: string }>> => {
  const { stdout } = await run("git", ["-C", repoPath, "worktree", "list", "--porcelain"]);
  const out: Array<{ path: string; branch: string; head: string }> = [];
  let current: { path: string; branch: string; head: string } | null = null;
  for (const line of stdout.split("\n")) {
    if (line.startsWith("worktree ")) {
      current = { path: line.slice(9), branch: "", head: "" };
      out.push(current);
    } else if (current && line.startsWith("HEAD ")) {
      current.head = line.slice(5, 12);
    } else if (current && line.startsWith("branch ")) {
      current.branch = line.slice(7).replace("refs/heads/", "");
    }
  }
  return out;
};

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  headRefName: string;
  baseRefName: string;
}

/** Open PRs for the repo at `repoPath`; a repo with no GitHub remote yields none rather than an error. */
export const openPullRequests = async (repoPath: string): Promise<PullRequest[]> => {
  try {
    const { stdout } = await run(
      "gh",
      ["pr", "list", "--json", "number,title,url,isDraft,headRefName,baseRefName"],
      { cwd: repoPath },
    );
    return JSON.parse(stdout) as PullRequest[];
  } catch (err) {
    const message = (err as { stderr?: string }).stderr ?? "";
    if (/no git remotes|not a git repository|could not determine|none of the git remotes/i.test(message)) return [];
    throw err;
  }
};

/** A gh failure that only means the repo has nothing to list: no GitHub remote, or issues turned off. */
const NOTHING_ON_GITHUB = /no git remotes|not a git repository|could not determine|none of the git remotes|has disabled issues/i;

export interface GithubRef {
  number: number;
  kind: "pr" | "issue";
  title: string;
  state: string;
  url: string;
  isDraft?: boolean;
  headRefName?: string;
}

/** Repos that answered there is nothing on GitHub: not asked again until the server restarts, since a project can hold a dozen. */
const notOnGithub = new Set<string>();

/** The repo's pull requests and issues, open and closed, newest first: what a `#71` can name. */
export const githubRefs = async (repoPath: string, limit = 300): Promise<GithubRef[]> => {
  const list = async (kind: "pr" | "issue", fields: string): Promise<GithubRef[]> => {
    const asked = `${kind} ${repoPath}`;
    if (notOnGithub.has(asked)) return [];
    try {
      const { stdout } = await run("gh", [kind, "list", "--state", "all", "--limit", String(limit), "--json", fields], { cwd: repoPath });
      return (JSON.parse(stdout) as Omit<GithubRef, "kind">[]).map((r) => ({ ...r, kind }));
    } catch (err) {
      if (!NOTHING_ON_GITHUB.test((err as { stderr?: string }).stderr ?? "")) throw err;
      notOnGithub.add(asked);
      return [];
    }
  };
  const [prs, issues] = await Promise.all([
    list("pr", "number,title,state,url,isDraft,headRefName"),
    list("issue", "number,title,state,url"),
  ]);
  return [...prs, ...issues];
};

export interface PullRequestDetail {
  headRefName: string;
  baseRefName: string;
  mergeable: string;
  reviewDecision: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  updatedAt: string;
  author: { login: string };
  statusCheckRollup: Array<{ name?: string; context?: string; status?: string; conclusion?: string; state?: string }>;
}

export const pullRequestDetail = async (repoPath: string, n: number): Promise<PullRequestDetail> => {
  const { stdout } = await run("gh", ["pr", "view", String(n), "--json", "headRefName,baseRefName,mergeable,reviewDecision,additions,deletions,changedFiles,updatedAt,author,statusCheckRollup"], { cwd: repoPath });
  return JSON.parse(stdout) as PullRequestDetail;
};

export interface IssueDetail {
  updatedAt: string;
  author: { login: string };
  assignees: Array<{ login: string }>;
  labels: Array<{ name: string }>;
}

export const issueDetail = async (repoPath: string, n: number): Promise<IssueDetail> => {
  const { stdout } = await run("gh", ["issue", "view", String(n), "--json", "updatedAt,author,assignees,labels"], { cwd: repoPath });
  return JSON.parse(stdout) as IssueDetail;
};

/** Local branches, and the remote's that have no local twin, by short name, each with the ref git can read it at. */
export const branchNames = async (repoPath: string): Promise<Array<{ name: string; ref: string }>> => {
  const { stdout } = await run("git", ["-C", repoPath, "for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin"]);
  const out = new Map<string, string>();
  for (const full of stdout.split("\n").filter(Boolean)) {
    const local = full.match(/^refs\/heads\/(.+)$/)?.[1];
    const remote = full.match(/^refs\/remotes\/origin\/(.+)$/)?.[1];
    if (local) out.set(local, local);
    else if (remote && remote !== "HEAD" && !out.has(remote)) out.set(remote, `origin/${remote}`);
  }
  return [...out].map(([name, ref]) => ({ name, ref }));
};

/** The branch the repo's work lands on: the remote's HEAD when it has one, else main, else master, else what is checked out. */
export const defaultBranchOf = async (repoPath: string): Promise<string> => {
  const remote = await run("git", ["-C", repoPath, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"]).then((r) => r.stdout.trim().replace(/^origin\//, ""), () => "");
  if (remote) return remote;
  const names = (await branchNames(repoPath)).map((b) => b.name);
  for (const name of ["main", "master"]) if (names.includes(name)) return name;
  return (await run("git", ["-C", repoPath, "branch", "--show-current"])).stdout.trim();
};

/** How far `branch` has moved from `base`, each way, where it left, and when it last moved. */
export const aheadBehind = async (repoPath: string, base: string, branch: string): Promise<{ ahead: number; behind: number; mergeBase: string; lastCommit: string }> => {
  const [{ stdout: counts }, { stdout: fork }, { stdout: last }] = await Promise.all([
    run("git", ["-C", repoPath, "rev-list", "--left-right", "--count", `${base}...${branch}`]),
    run("git", ["-C", repoPath, "merge-base", base, branch]),
    run("git", ["-C", repoPath, "log", "-1", "--format=%cI %h %s", branch]),
  ]);
  const [behind, ahead] = counts.trim().split(/\s+/).map(Number);
  return { ahead, behind, mergeBase: fork.trim(), lastCommit: last.trim() };
};

export interface BackgroundAgent {
  id: string;
  sessionId: string;
  cwd: string;
  name?: string;
  state?: string;
  startedAt?: number;
  /** Present while the process is up, whatever the state word says; gone once the process is down. */
  pid?: number;
}

/** Claude Code's own background sessions started under `cwd` (`claude --bg`), via its JSON listing. */
/** A background session's terminal states, as `claude agents` reports them. */
export const FINISHED = /^(done|exited|stopped|down)$/;

/**
 * The background sessions in a listing, each said as it is. The listing carries a `pid` exactly
 * while the process is up; a session that died mid-turn (a lost connection) stays listed under
 * its last word, `blocked` or `working`, for good. Such a session is said `down`, which is a
 * finished word, so the mission sweep, the ship sweep and the audits all read it as ended.
 */
export const listedAgents = (all: Array<BackgroundAgent & { kind: string }>): BackgroundAgent[] =>
  all.filter((a) => a.kind === "background").map((a) => (a.pid || FINISHED.test(a.state ?? "") ? a : { ...a, state: "down" }));

export const backgroundAgents = async (cwd: string): Promise<BackgroundAgent[]> => {
  const { stdout } = await run("claude", ["agents", "--json", "--all", "--cwd", cwd]);
  return listedAgents(JSON.parse(stdout));
};

/** End a background session. `claude stop` refuses on stdout with exit 0, so a refusal is not an exception. */
export const stopAgent = async (claudeId: string): Promise<void> => {
  await run("claude", ["stop", claudeId]).catch(() => undefined);
};

/* ---------- branches and worktrees, for a mission's flight ---------- */

const branchExists = async (repoPath: string, branch: string): Promise<boolean> => {
  try {
    await run("git", ["-C", repoPath, "show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
};

/** Create `branch` at `from` unless it is already there. Never checks anything out. */
/**
 * Ignore paths in one repo without committing anything: `.git/info/exclude` is local, shared by
 * the repo's worktrees, and read by every git command. The mission's worktrees and the scratch
 * folders inside them go here before any are made, so a careless `git add -A` on a base branch
 * cannot sweep a worktree in as an embedded repo. Idempotent.
 */
export const excludeLocally = async (repoPath: string, patterns: string[]): Promise<void> => {
  const file = join(await commonDirOf(repoPath), "info", "exclude");
  const existing = await readFile(file, "utf8").catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return ""; throw err; });
  const have = new Set(existing.split("\n").map((l) => l.trim()));
  const missing = patterns.filter((p) => !have.has(p));
  if (!missing.length) return;
  await mkdir(dirname(file), { recursive: true });
  // A file whose last line has no newline would otherwise have the first pattern glued onto it, un-ignoring both.
  await appendFile(file, `${existing && !existing.endsWith("\n") ? "\n" : ""}${missing.join("\n")}\n`, "utf8");
};

export const ensureBranch = async (repoPath: string, branch: string, from = "HEAD"): Promise<void> => {
  if (await branchExists(repoPath, branch)) return;
  await run("git", ["-C", repoPath, "branch", branch, from]);
};

/**
 * A worktree at `path` on `branch`, branched from `from` when it is new. Idempotent, so a
 * sweep that runs twice does not fail: an existing worktree at that path is accepted as is.
 */
export const ensureWorktree = async (repoPath: string, path: string, branch: string, from: string): Promise<void> => {
  if ((await worktrees(repoPath)).some((w) => w.path === path)) return;
  await ensureBranch(repoPath, branch, from);
  await run("git", ["-C", repoPath, "worktree", "add", path, branch]);
};

/** Commit subjects on `branch` that `base` does not have, oldest first. Empty means the branch did nothing. */
export const commitsAhead = async (repoPath: string, base: string, branch: string): Promise<string[]> => {
  const { stdout } = await run("git", ["-C", repoPath, "log", "--reverse", "--format=%h %s", `${base}..${branch}`]);
  return stdout.split("\n").filter(Boolean);
};

/** The paths a branch changed since it left its base. */
export const changedFiles = async (repoPath: string, base: string, branch: string): Promise<string[]> => {
  const { stdout } = await run("git", ["-C", repoPath, "diff", "--name-only", `${base}..${branch}`]);
  return stdout.split("\n").filter(Boolean);
};

/**
 * Merge `branch` into whatever is checked out at `worktreePath`. A conflict is reported, not
 * thrown: the merge is aborted and the conflicting paths come back so the mission can say
 * plainly which work collided rather than leaving a half-merged index behind.
 */
export const mergeInto = async (worktreePath: string, branch: string, message: string): Promise<{ merged: boolean; sha?: string; conflicts?: string[] }> => {
  try {
    await run("git", ["-C", worktreePath, "merge", "--no-ff", "-m", message, branch]);
  } catch {
    const { stdout } = await run("git", ["-C", worktreePath, "diff", "--name-only", "--diff-filter=U"]).catch(() => ({ stdout: "" }));
    await run("git", ["-C", worktreePath, "merge", "--abort"]).catch(() => undefined);
    return { merged: false, conflicts: stdout.split("\n").filter(Boolean) };
  }
  const { stdout: sha } = await run("git", ["-C", worktreePath, "rev-parse", "--short", "HEAD"]);
  return { merged: true, sha: sha.trim() };
};

/** `<branch>` as a full sha, from the repo rather than from any worktree. */
export const revParse = async (repoPath: string, rev: string): Promise<string> =>
  (await run("git", ["-C", repoPath, "rev-parse", rev])).stdout.trim();

/** `git diff --stat a..b`, empty when the range is empty or either end is missing. */
export const diffStat = async (repoPath: string, from: string, to: string): Promise<string> => {
  const { stdout } = await run("git", ["-C", repoPath, "diff", "--stat", `${from}..${to}`]).catch(() => ({ stdout: "" }));
  return stdout.trim();
};

/**
 * The command line for a Claude session Maverick launches, background or in one of its own
 * terminals. Every launch goes through here, which is what makes the reply format a fact about
 * every session rather than a thing each prompt builder has to remember.
 */
export const claudeArgs = (o: { prompt?: string; bg?: boolean; schema?: object; sessionId?: string; resume?: string; agent?: string; name?: string; tools?: string }): string[] => [
  // A turn held to a schema prints one JSON result and answers in the schema, so it does not take the six sections.
  ...(o.schema ? ["-p", "--output-format", "json", "--json-schema", JSON.stringify(o.schema), "--permission-mode", "auto"] : []),
  ...(o.bg ? ["--bg", "--permission-mode", "auto"] : []),
  ...(o.sessionId ? ["--session-id", o.sessionId] : []),
  ...(o.resume ? ["--resume", o.resume] : []),
  ...(o.agent ? ["--agent", o.agent] : []),
  ...(o.name ? ["--name", o.name.slice(0, 60)] : []),
  ...(o.tools ? ["--tools", o.tools] : []),
  ...(o.schema ? [] : REPLY_FORMAT_ARGS),
  ...(o.prompt ? [o.prompt] : []),
];

/**
 * Why a command failed, in its own words: the line of its stderr that says so, a `fatal:` or
 * `error:` line first, else the last. The error's message is the whole command line, a prompt and
 * all for `claude`, which buried an untrusted workspace under a brief and a missing remote under
 * a push.
 */
export const whyFailed = (err: Error & { stderr?: string }): string => {
  const lines = (err.stderr ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^(fatal|error):/i.test(l)) ?? lines.at(-1) ?? err.message.split("\n")[0];
};

/** Start a background Claude session and return the id it prints. `tools` fences it the way the CAG is fenced. */
export interface ClaudeAuth { loggedIn?: boolean; loginExpiresAt?: string }

/** What `claude auth status` reports, or undefined when it does not answer. */
export const claudeAuth = async (): Promise<ClaudeAuth | undefined> => {
  try {
    return JSON.parse((await run("claude", ["auth", "status"], { timeout: 15_000 })).stdout) as ClaudeAuth;
  } catch {
    return undefined;
  }
};

/** Hours a login has left; NaN when it reports no expiry. */
export const hoursLeft = (expires: string | undefined, now = Date.now()): number => (Date.parse(expires ?? "") - now) / 3_600_000;

const AUTH_TTL_MS = 5 * 60_000;
let authSeen: { at: number; auth: ClaudeAuth | undefined } | undefined;

/**
 * Why a session must not be launched now, or undefined. A session started on a login that has
 * ended blocks at once and waits for a person, so after one expiry every launch the sweep made
 * became another stuck session (2026-11-04). Read at most every five minutes; a status that does
 * not answer launches, since a launch that fails says why on its own.
 */
export const launchRefused = async (now = Date.now(), read: () => Promise<ClaudeAuth | undefined> = claudeAuth): Promise<string | undefined> => {
  if (!authSeen || now - authSeen.at > AUTH_TTL_MS) authSeen = { at: now, auth: await read() };
  const auth = authSeen.auth;
  if (!auth) return undefined;
  if (!auth.loggedIn || hoursLeft(auth.loginExpiresAt, now) <= 0) {
    authSeen = undefined;
    return "the claude login has ended, so nothing is launched until you log in again (run `claude`); the mission carries on from there";
  }
  return undefined;
};

/**
 * Give a session started in `dir` these variables in every shell it opens, through the folder's
 * `.claude/settings.local.json`. The environment a `claude --bg` is spawned with never reaches the
 * session (the background daemon hands out sessions it started with its own), and an `export` in
 * one shell is gone by the next; a settings file's `env` is read by every call and wins over both.
 * Merged into a file that is already there.
 */
export const sessionEnv = async (dir: string, env: Record<string, string>): Promise<void> => {
  const file = join(dir, ".claude", "settings.local.json");
  const existing = await readFile(file, "utf8").then((t) => JSON.parse(t) as { env?: Record<string, string> }, (err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return {}; throw err; });
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify({ ...existing, env: { ...existing.env, ...env } }, null, 2)}\n`, "utf8");
};

export const spawnBackgroundAgent = async (cwd: string, name: string, prompt: string, agent?: string, tools?: string): Promise<string> => {
  const refused = await launchRefused();
  if (refused) throw new Error(refused);
  const { stdout } = await run("claude", claudeArgs({ prompt, bg: true, agent, name, tools }), { cwd }).catch((err: Error & { stderr?: string }) => {
    throw new Error(`claude --bg did not start in ${cwd}: ${whyFailed(err)}`);
  });
  const id = stdout.match(/backgrounded\s*·\s*([0-9a-f]+)/)?.[1];
  if (!id) throw new Error(`could not read the background session id from:\n${stdout}`);
  return id;
};

/** The branch a repo is currently on; empty on a detached HEAD. */
export const currentBranch = async (repoPath: string): Promise<string> => {
  const { stdout } = await run("git", ["-C", repoPath, "rev-parse", "--abbrev-ref", "HEAD"]);
  const name = stdout.trim();
  return name === "HEAD" ? "" : name;
};

/**
 * Open a pull request with `gh` and return its url. Used where a project's own rules forbid
 * Maverick merging anything: the mission's output is then a PR per repo and a person decides.
 */
export const openPullRequest = async (repoPath: string, head: string, base: string, title: string, body: string): Promise<string> => {
  const { stdout } = await run("gh", ["pr", "create", "--head", head, "--base", base, "--title", title, "--body", body], { cwd: repoPath }).catch(async (err: { stderr?: string }) => {
    // An existing PR for this head is the answer, not a failure: report the one that is open.
    const existing = await run("gh", ["pr", "list", "--head", head, "--json", "url", "--jq", ".[0].url"], { cwd: repoPath }).catch(() => ({ stdout: "" }));
    if (existing.stdout.trim()) return { stdout: existing.stdout };
    throw Object.assign(new Error(`gh pr create failed in ${repoPath}`), { stderr: err.stderr });
  });
  return stdout.trim().split("\n").filter(Boolean).pop() ?? "";
};

/** Push a branch to `origin`, setting upstream the first time. */
export const pushBranch = async (repoPath: string, branch: string): Promise<void> => {
  await run("git", ["-C", repoPath, "push", "--set-upstream", "origin", branch]);
};

/**
 * Advance `base` to `branch` on the remote, for a repo whose own process says its work lands
 * there directly rather than through review. Deliberately narrow:
 *
 * - it only ever runs for a repo that opted in by name in the project's own `maverick.json`;
 * - it refuses unless `branch` already contains every commit on `origin/<base>`, so it can
 *   only ever fast-forward;
 * - it never passes `--force` or `--force-with-lease`, so the remote refuses anything else
 *   regardless of what this thinks;
 * - a base that has moved is reported and left alone, because reconciling it is a person's
 *   job, not a sweep's.
 */
export const pushFastForward = async (repoPath: string, branch: string, base: string): Promise<string> => {
  await run("git", ["-C", repoPath, "fetch", "origin", base]);
  const { stdout: behind } = await run("git", ["-C", repoPath, "rev-list", "--count", `${branch}..origin/${base}`]);
  if (Number(behind.trim()) > 0) {
    throw new Error(`${base} is ${behind.trim()} commit(s) ahead of ${branch} in ${repoPath}, so this would not be a fast-forward. Rebase it yourself; nothing here will force it.`);
  }
  await run("git", ["-C", repoPath, "push", "origin", `${branch}:${base}`]);
  const { stdout: sha } = await run("git", ["-C", repoPath, "rev-parse", "--short", branch]);
  return sha.trim();
};

/** Drop a worktree and the directory with it; one that is already gone is not an error. */
export const removeWorktree = async (repoPath: string, path: string): Promise<void> => {
  try {
    await run("git", ["-C", repoPath, "worktree", "remove", "--force", path]);
  } catch (err) {
    if (!/is not a working tree|No such file|not a valid/i.test((err as { stderr?: string }).stderr ?? "")) throw err;
  }
};
