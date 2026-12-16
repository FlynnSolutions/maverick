/**
 * What the page shows when a reference to a piece of work is hovered or opened: the card (fast,
 * from the entity index and caches already warm) and the full breakdown (live gh and git on top).
 *
 * The catalog is what a reference can name in one project right now: its pull requests and
 * issues, its branches (each repo's default branch left out: a chip on `main` says nothing),
 * its worktrees (the main checkout left out), and its tracker items by title. It is cached per
 * project for `config.liveCacheMs` and served stale while a fresh one is read, so only the first
 * look at a project after a start waits on gh. The index keeps references as they were written, and
 * the catalog says which of them name one entity (`keysFor`). The estimate is the mission briefing's own (`estimateOf` over `measuredPace`),
 * applied to what is left, and only where a mission's plan covers the work; anything else has
 * none, and says so.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { branchKey, ghFieldKey, ghKey, itemKey, itemName, worktreeKey } from "../web/entity-refs.js";
import { config } from "./config.ts";
import { readIndex, refreshIndex, touchesOf, type EntityIndex, type SessionTouch } from "./entities.ts";
import { FINISHED, aheadBehind, branchNames, defaultBranchOf, diffStat, githubRefs, issueDetail, pullRequestDetail, reposUnder, underPath, worktrees, type GithubRef } from "./git.ts";
import { liveCache, readRegistrySessions, type ClaudeSession } from "./live.ts";
import { estimateOf, listMissions, measuredPace, type Estimate, type Mission, type MissionTask } from "./missions.ts";
import { readProjects, type Project } from "./projects.ts";
import { over } from "./questions.ts";
import { readSessions } from "./sessions.ts";
import { glance } from "./transcript.ts";
import { parseTracker, type Item } from "./trackers.ts";
import { hasStage, workflowOf } from "./workflows.ts";

/* ---------- the catalog: what a reference can name ---------- */

/** One piece of work a reference can name. `repo` is the label `reposUnder` gives it. */
export type Entity = { key: string } & (
  | { kind: "pr" | "issue"; repo: string; gh: GithubRef }
  | { kind: "branch"; repo: string; name: string; ref: string }
  | { kind: "worktree"; repo: string; path: string; branch: string }
  | { kind: "item"; item: Item; tracker: number; column: string }
);

export interface Catalog {
  repos: Array<{ label: string; path: string; base: string }>;
  /** Everything a reference can name, by its full key. */
  entities: Map<string, Entity>;
  /** A key written without its repo (`gh:7`, `branch:feat/x`), to every full key it could mean. */
  bare: Map<string, string[]>;
  /** Every checkout, the main ones included, for who is sitting on a branch. */
  checkouts: Array<{ repo: string; path: string; branch: string }>;
  /** What could not be read, said rather than swallowed. */
  errors: string[];
}

export const emptyCatalog = (): Catalog => ({ repos: [], entities: new Map(), bare: new Map(), checkouts: [], errors: [] });

export const addEntity = (cat: Catalog, entity: Entity): void => {
  if (cat.entities.has(entity.key)) return;
  cat.entities.set(entity.key, entity);
  const bare = entity.kind === "branch" ? branchKey(entity.name) : entity.kind === "pr" || entity.kind === "issue" ? ghKey(entity.gh.number) : null;
  if (bare) cat.bare.set(bare, [...(cat.bare.get(bare) ?? []), entity.key]);
};

const buildCatalog = async (project: Project): Promise<Catalog> => {
  const errors: string[] = [];
  const said = <T>(what: string, fallback: T) => (err: Error): T => { errors.push(`${what}: ${err.message.split("\n")[0]}`); return fallback; };
  const repos = await reposUnder(project.path);
  const perRepo = await Promise.all(repos.map(async (r) => {
    const [base, refs, branches, trees] = await Promise.all([
      defaultBranchOf(r.path).catch(said(`${r.label} default branch`, "main")),
      githubRefs(r.path).catch(said(`${r.label} gh`, [] as GithubRef[])),
      branchNames(r.path).catch(said(`${r.label} branches`, [] as Array<{ name: string; ref: string }>)),
      worktrees(r.path).catch(said(`${r.label} worktrees`, [] as Array<{ path: string; branch: string; head: string }>)),
    ]);
    return { ...r, base, refs, branches, trees };
  }));
  const cat: Catalog = { ...emptyCatalog(), repos: perRepo.map(({ label, path, base }) => ({ label, path, base })), errors };
  for (const r of perRepo) {
    for (const gh of r.refs) {
      const key = ghFieldKey(gh.url);
      if (key) addEntity(cat, { key, kind: gh.kind, repo: r.label, gh });
    }
    for (const b of r.branches) if (b.name !== r.base) addEntity(cat, { key: branchKey(b.name, r.label), kind: "branch", repo: r.label, name: b.name, ref: b.ref });
    for (const t of r.trees) {
      cat.checkouts.push({ repo: r.label, path: t.path, branch: t.branch });
      if (t.path !== r.path) addEntity(cat, { key: worktreeKey(t.path), kind: "worktree", repo: r.label, path: t.path, branch: t.branch });
    }
  }
  await Promise.all(project.trackers.map(async (t, i) => {
    const tracker = parseTracker(await readFile(t.path, "utf8").catch(said(`tracker ${t.label}`, "")));
    for (const section of tracker.sections) for (const g of section.groups) for (const item of g.items) {
      if (itemName(item.title)) addEntity(cat, { key: itemKey(item.title), kind: "item", item, tracker: i, column: section.heading });
    }
  }));
  return cat;
};

const catalogs = new Map<string, { at: number; value: Promise<Catalog> }>();

/** The project's catalog, read at most every `liveCacheMs`; past that the old one answers while a new one is read. */
export const catalogOf = (project: Project): Promise<Catalog> => {
  const hit = catalogs.get(project.id);
  if (hit && Date.now() - hit.at < config.liveCacheMs) return hit.value;
  const fresh = buildCatalog(project);
  if (!hit) {
    const entry = { at: Date.now(), value: fresh };
    catalogs.set(project.id, entry);
    fresh.catch(() => { if (catalogs.get(project.id) === entry) catalogs.delete(project.id); });
    return fresh;
  }
  hit.at = Date.now(); // one read per interval, however many ask
  fresh.then(() => catalogs.set(project.id, { at: Date.now(), value: fresh }), (err: Error) => console.error(`entity catalog for ${project.name}:`, err.message));
  return hit.value;
};

const expand = (project: Project, path: string): string => {
  const abs = path.startsWith("~/") ? join(homedir(), path.slice(2)) : path.startsWith("/") ? path : join(project.path, path);
  return abs.replace(/\/$/, "");
};

/** What a key names, or null. A key without its repo names something only when one repo has it: two repos' `#7` is no answer, not the first. */
export const entityOf = (cat: Catalog, project: Project, key: string): Entity | null => {
  const full = key.startsWith("worktree:") ? worktreeKey(expand(project, key.slice("worktree:".length))) : key;
  const bare = cat.bare.get(full);
  return cat.entities.get(full) ?? (bare?.length === 1 ? cat.entities.get(bare[0])! : null);
};

/** The checkout a folder is in: the deepest, since a worktree usually sits inside the main one. */
const checkoutOf = (cat: Catalog, cwd: string): Catalog["checkouts"][number] | undefined =>
  cat.checkouts.filter((c) => underPath(cwd, c.path)).sort((a, b) => b.path.length - a.path.length)[0];

/** The full keys a key in the index stands for. Where a session stood (`checkout:<branch>@<cwd>`) is two things, its branch and its worktree. */
const meant = (cat: Catalog, project: Project, written: string): string[] => {
  const stood = written.match(/^checkout:(.*?)@(\/.*)$/);
  if (!stood) return [entityOf(cat, project, written)?.key ?? ""].filter(Boolean);
  const at = checkoutOf(cat, stood[2]);
  return at ? [branchKey(stood[1], at.repo), worktreeKey(at.path)].filter((k) => cat.entities.has(k)) : [];
};

const written = new WeakMap<Catalog, { at: number; keys: Map<string, string[]> }>();

/** Every key in the index that stands for one of `entities`, worked out once per catalog and index refresh. */
export const keysFor = (cat: Catalog, project: Project, index: EntityIndex, entities: Entity[], at: number): Set<string> => {
  let hit = written.get(cat);
  if (hit?.at !== at) {
    hit = { at, keys: new Map() };
    for (const key of Object.keys(index.entities[project.id] ?? {})) for (const full of meant(cat, project, key)) hit.keys.set(full, [...(hit.keys.get(full) ?? []), key]);
    written.set(cat, hit);
  }
  return new Set(entities.flatMap((e) => hit.keys.get(e.key) ?? []));
};

/** Which of `keys` name something real, as `{ asked: { key, kind } }`; anything left out stays plain text. */
export const resolveRefs = async (project: Project, keys: string[]): Promise<Record<string, { key: string; kind: Entity["kind"] }>> => {
  const cat = await catalogOf(project);
  const out: Record<string, { key: string; kind: Entity["kind"] }> = {};
  for (const asked of keys) {
    const entity = entityOf(cat, project, asked);
    if (entity) out[asked] = { key: entity.key, kind: entity.kind };
  }
  return out;
};

/* ---------- the index, refreshed behind the requests ---------- */

let index: Promise<EntityIndex> | null = null;
let refreshing: Promise<void> | null = null;
let refreshedAt = 0;
const REFRESH_EVERY_MS = 30_000;

const loadIndex = (): Promise<EntityIndex> => {
  if (!index) {
    index = readIndex(config.entitiesFile);
    index.catch(() => { index = null; });
  }
  return index;
};

/** Read every project's transcripts forward and rebuild the records' part. One at a time; a caller during a refresh shares it. */
export const refreshEntities = (): Promise<void> => {
  refreshing ??= (async () => {
    const projects = await readProjects();
    const missions = (await Promise.all(projects.map((p) => listMissions(p.id)))).flat();
    await refreshIndex({ file: config.entitiesFile, projectsDir: config.claudeProjectsDir, projects, records: await readSessions(config.sessionsDir), missions }, await loadIndex());
    refreshedAt = Date.now();
  })().finally(() => { refreshing = null; });
  return refreshing;
};

/** The index as it stands, with a refresh started behind it when it is old; a card never waits for the scan. */
const currentIndex = async (): Promise<{ index: EntityIndex; indexing: boolean }> => {
  if (Date.now() - refreshedAt > REFRESH_EVERY_MS) refreshEntities().catch((err: Error) => console.error("entity index refresh:", err.message));
  return { index: await loadIndex(), indexing: refreshedAt === 0 };
};

/* ---------- what belongs together ---------- */

/** The work whose history is one history: a PR, its head branch and the worktrees on it; an item, its PR and its mission's branches. */
const relatedTo = (cat: Catalog, project: Project, entity: Entity, mission: Mission | undefined): Entity[] => {
  const related = new Set([entity]);
  const addBranch = (repo: string, name: string | undefined) => {
    if (!name || name === cat.repos.find((r) => r.label === repo)?.base) return;
    for (const e of cat.entities.values()) {
      if (e.kind === "item" || e.repo !== repo) continue;
      if ((e.kind === "branch" ? e.name : e.kind === "worktree" ? e.branch : e.gh.headRefName) === name) related.add(e);
    }
  };
  const follow = (e: Entity) => {
    if (e.kind === "pr") addBranch(e.repo, e.gh.headRefName);
    else if (e.kind === "branch") addBranch(e.repo, e.name);
    else if (e.kind === "worktree") addBranch(e.repo, e.branch);
  };
  follow(entity);
  const field = entity.kind === "item" && entity.item.fields.pr ? ghFieldKey(entity.item.fields.pr) : null;
  const pr = field && entityOf(cat, project, field);
  if (pr) { related.add(pr); follow(pr); }
  for (const r of mission?.repos ?? []) addBranch(r.label, r.branch);
  return [...related];
};

/* ---------- the estimate ---------- */

/** The live mission whose plan covers this entity, and the task when the entity is one task's. */
export const coveringMission = (missions: Mission[], entity: Entity): { mission: Mission; task?: MissionTask } | undefined => {
  const live = missions.filter((m) => !over(m));
  const tasks = (m: Mission) => m.milestones.flatMap((x) => x.tasks);
  const covering = (isTask: (t: MissionTask) => boolean, isRepo: (r: Mission["repos"][number]) => boolean) => {
    for (const mission of live) {
      const task = tasks(mission).find(isTask);
      if (task) return { mission, task };
      if (mission.repos.some(isRepo)) return { mission };
    }
    return undefined;
  };
  const onBranch = (repo: string, name: string) => covering((t) => t.repo === repo && t.branch === name, (r) => r.label === repo && r.branch === name);
  switch (entity.kind) {
    case "branch": return onBranch(entity.repo, entity.name);
    case "worktree": return covering((t) => t.worktree === entity.path, (r) => r.integration === entity.path);
    case "pr": return covering(() => false, (r) => Boolean(r.landed) && ghFieldKey(r.landed!) === entity.key) ?? (entity.gh.headRefName ? onBranch(entity.repo, entity.gh.headRefName) : undefined);
    case "issue": return undefined;
    case "item": {
      const { fields, title } = entity.item;
      const mission = live.find((m) => m.id === fields.mission);
      const task = mission && fields.milestone ? tasks(mission).find((t) => itemName(t.title) === itemName(title)) : undefined;
      return mission && { mission, ...(task ? { task } : {}) };
    }
  }
};

export interface PeekEstimate {
  mission: { id: string; name: string; status: string };
  task?: { id: string; title: string; status: string };
  /** Agent minutes left, the briefing's way: the longest `needs` chain of what is left, times the measured pace. */
  minutes: number;
  tasksLeft: number;
  basis: Estimate["basis"];
}

const DONE_TASK = new Set(["passed", "handed-back"]);

export const estimateFor = async (covered: { mission: Mission; task?: MissionTask }): Promise<PeekEstimate> => {
  const { mission, task } = covered;
  const review = hasStage(workflowOf(mission), "review");
  const left = mission.milestones
    .filter((m) => !m.merged)
    .map((m) => ({ ...m, tasks: m.tasks.filter((t) => !DONE_TASK.has(t.status) && (!task || t.id === task.id)) }))
    .filter((m) => m.tasks.length);
  const est = estimateOf(left, await measuredPace(undefined, review), { review });
  return {
    mission: { id: mission.id, name: mission.name, status: mission.status },
    ...(task ? { task: { id: task.id, title: task.title, status: task.status } } : {}),
    minutes: left.length ? est.minutes : 0,
    tasksLeft: left.reduce((n, m) => n + m.tasks.length, 0),
    basis: est.basis,
  };
};

/* ---------- who is on it now ---------- */

export interface OnIt {
  who: string;
  what?: string;
  status?: string;
  href?: string;
}

const workspaceHref = (project: Project, strip: string) => `/?project=${encodeURIComponent(project.id)}&view=workspace&session=${encodeURIComponent(strip)}`;
const missionHref = (project: Project, id: string) => `/mission.html?project=${encodeURIComponent(project.id)}&mission=${encodeURIComponent(id)}`;

const FLYING = new Set(["flying", "reviewing"]);
const RECENT_MS = 15 * 60_000;

const whoIsOn = async (project: Project, cat: Catalog, related: Entity[], missions: Mission[], history: SessionTouch[], registry: ClaudeSession[]): Promise<OnIt[]> => {
  const keys = new Set(related.map((e) => e.key));
  const at = (cwd: string) => {
    const c = checkoutOf(cat, cwd);
    return c !== undefined && (keys.has(worktreeKey(c.path)) || keys.has(branchKey(c.branch, c.repo)));
  };
  const recent = new Set(history.filter((t) => Date.now() - Date.parse(t.last) < RECENT_MS).map((t) => t.session));
  const here = registry.filter((s) => at(s.cwd) || recent.has(s.sessionId));
  const out: OnIt[] = await Promise.all(here.map(async (s) => {
    const g = await glance(s.cwd, s.sessionId);
    return { who: s.name ?? g.title ?? "a Claude session", what: g.lastPrompt, status: s.status, href: workspaceHref(project, `pid:${s.pid}`) };
  }));
  const seen = new Set(here.map((s) => s.sessionId));
  for (const a of liveCache.get(project.id)?.value.backgroundAgents ?? []) {
    if (seen.has(a.sessionId) || !(at(a.cwd) || recent.has(a.sessionId)) || FINISHED.test(a.state ?? "")) continue;
    seen.add(a.sessionId);
    out.push({ who: a.name ?? "a background session", status: a.state, href: workspaceHref(project, `bg:${a.id}`) });
  }
  for (const m of missions.filter((m) => !over(m))) {
    for (const t of m.milestones.flatMap((x) => x.tasks)) {
      if (!FLYING.has(t.status) || (t.sessionId && seen.has(t.sessionId))) continue;
      if (!(t.branch && keys.has(branchKey(t.branch, t.repo))) && !(t.worktree && keys.has(worktreeKey(t.worktree))) && !keys.has(itemKey(t.title))) continue;
      out.push({ who: `${t.status === "reviewing" ? "RIO" : "Wingman"} · ${t.title}`, what: m.name, status: t.status, href: missionHref(project, m.id) });
    }
  }
  return out;
};

/* ---------- the card and the breakdown ---------- */

export interface SessionRow {
  title: string;
  first: string;
  last: string;
  worked: boolean;
  href?: string;
  /** For a session with nowhere in Maverick to open it: the command that resumes it. */
  resume?: string;
}

export interface Peek {
  key: string;
  kind: Entity["kind"];
  title: string;
  /** One line: the state as gh or the tracker words it. */
  state: string;
  url?: string;
  repo?: string;
  now: OnIt[];
  last?: { at: string; who: string };
  estimate: PeekEstimate | null;
  sessions: number;
  /** The first read since the server started has not finished; the history may be short. */
  indexing: boolean;
  errors: string[];
}

const ghState = (r: GithubRef): string => (r.isDraft && r.state === "OPEN" ? "open · draft" : r.state.toLowerCase());

const headline = (e: Entity): Pick<Peek, "title" | "state" | "url" | "repo"> => {
  switch (e.kind) {
    case "pr":
    case "issue": return { title: `#${e.gh.number} ${e.gh.title}`, state: ghState(e.gh), url: e.gh.url, repo: e.repo };
    case "branch": return { title: e.name, state: e.ref.startsWith("origin/") ? "branch · on the remote only" : "branch", repo: e.repo };
    case "worktree": return { title: e.path, state: e.branch ? `worktree on ${e.branch}` : "worktree · detached", repo: e.repo };
    case "item": return { title: itemName(e.item.title), state: `${e.item.checked ? "done" : "open"} · ${e.column.replace(/^[^\p{L}]+/u, "").trim()}` };
  }
};

const sessionRow = (project: Project, t: SessionTouch, registry: ClaudeSession[]): SessionRow => {
  const live = registry.find((s) => s.sessionId === t.session);
  const href = live ? workspaceHref(project, `pid:${live.pid}`) : t.mission ? missionHref(project, t.mission) : undefined;
  const resumable = !href && /^[0-9a-f-]{36}$/.test(t.session);
  return {
    title: t.title ?? t.label ?? (t.session.startsWith("record:") ? t.session.slice(7) : "untitled session"),
    first: t.first,
    last: t.last,
    worked: t.worked,
    ...(href ? { href } : {}),
    ...(resumable ? { resume: `claude --resume ${t.session}` } : {}),
  };
};

/** The card for one entity, and its history, which the card counts and the breakdown lists. No gh and no git. */
const cardOf = async (project: Project, cat: Catalog, entity: Entity): Promise<{ card: Peek; history: SessionRow[] }> => {
  const [{ index, indexing }, missions, registry] = await Promise.all([currentIndex(), listMissions(project.id), readRegistrySessions()]);
  const covered = coveringMission(missions, entity);
  const related = relatedTo(cat, project, entity, covered?.mission);
  const touches = touchesOf(index, project.id, keysFor(cat, project, index, related, refreshedAt));
  const history = touches.map((t) => sessionRow(project, t, registry));
  const [now, estimate] = await Promise.all([whoIsOn(project, cat, related, missions, touches, registry), covered ? estimateFor(covered) : null]);
  const card: Peek = {
    key: entity.key,
    kind: entity.kind,
    ...headline(entity),
    now,
    ...(history[0] ? { last: { at: history[0].last, who: history[0].title } } : {}),
    estimate,
    sessions: history.length,
    indexing,
    errors: cat.errors,
  };
  return { card, history };
};

/** The hover card. */
export const peekCard = async (project: Project, key: string): Promise<Peek | null> => {
  const cat = await catalogOf(project);
  const entity = entityOf(cat, project, key);
  return entity && (await cardOf(project, cat, entity)).card;
};

export interface PeekFull extends Peek {
  detail: Record<string, unknown>;
  history: SessionRow[];
}

const details = new Map<string, { at: number; value: Promise<Record<string, unknown>> }>();

/** gh and git for the breakdown, cached per entity for `liveCacheMs`. */
const liveDetail = (project: Project, cat: Catalog, entity: Entity): Promise<Record<string, unknown>> => {
  for (const [k, d] of details) if (Date.now() - d.at >= config.liveCacheMs) details.delete(k);
  const cacheKey = `${project.id}\u0000${entity.key}`;
  const hit = details.get(cacheKey);
  if (hit) return hit.value;
  const entry = { at: Date.now(), value: readDetail(project, cat, entity) };
  details.set(cacheKey, entry);
  entry.value.catch(() => { if (details.get(cacheKey) === entry) details.delete(cacheKey); });
  return entry.value;
};

const repoOf = (cat: Catalog, label: string) => cat.repos.find((r) => r.label === label)!;

const branchDetail = async (cat: Catalog, name: string, ref: string, repoLabel: string) => {
  const repo = repoOf(cat, repoLabel);
  const moved = await aheadBehind(repo.path, repo.base, ref);
  const stat = await diffStat(repo.path, moved.mergeBase, ref);
  const [at, sha, ...subject] = moved.lastCommit.split(" ");
  return { branch: name, base: repo.base, ahead: moved.ahead, behind: moved.behind, lastCommit: { at, sha, subject: subject.join(" ") }, diffStat: stat.split("\n").pop()?.trim() ?? "" };
};

/** A check's result, in the three words the page counts. */
const verdictOf = (result: string): "passed" | "failed" | "pending" =>
  /^(success|neutral|skipped)$/.test(result) ? "passed" : /^(failure|error|cancelled|timed_out|action_required|startup_failure)$/.test(result) ? "failed" : "pending";

const readDetail = async (project: Project, cat: Catalog, e: Entity): Promise<Record<string, unknown>> => {
  switch (e.kind) {
    case "issue": return { issue: await issueDetail(repoOf(cat, e.repo).path, e.gh.number) };
    case "pr": {
      const { statusCheckRollup, ...pr } = await pullRequestDetail(repoOf(cat, e.repo).path, e.gh.number);
      const checks = { passed: 0, failed: 0, pending: 0 };
      const failing: string[] = [];
      for (const c of statusCheckRollup) {
        const verdict = verdictOf((c.conclusion || c.state || c.status || "").toLowerCase());
        checks[verdict] += 1;
        if (verdict === "failed") failing.push(c.name ?? c.context ?? "check");
      }
      return { pr: { ...pr, checks, failing } };
    }
    case "branch": return branchDetail(cat, e.name, e.ref, e.repo);
    case "worktree": return { worktree: e.path, ...(e.branch ? await branchDetail(cat, e.branch, e.branch, e.repo) : {}) };
    case "item": {
      const { status, plan, pr, mission, milestone, created, kind, size } = e.item.fields;
      return { item: { column: e.column, tracker: project.trackers[e.tracker]?.label, description: e.item.description.trim(), fields: Object.fromEntries(Object.entries({ status, plan, pr, mission, milestone, created, kind, size }).filter(([, v]) => v)) } };
    }
  }
};

/** The breakdown: the card, the live detail from gh and git, and every session that touched it. */
export const peekFull = async (project: Project, key: string): Promise<PeekFull | null> => {
  const cat = await catalogOf(project);
  const entity = entityOf(cat, project, key);
  if (!entity) return null;
  const errors: string[] = [];
  const [{ card, history }, detail] = await Promise.all([
    cardOf(project, cat, entity),
    liveDetail(project, cat, entity).catch((err: Error) => { errors.push(`detail: ${err.message.split("\n")[0]}`); return {}; }),
  ]);
  return { ...card, errors: [...card.errors, ...errors], detail, history };
};
