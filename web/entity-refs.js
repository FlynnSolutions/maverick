// What counts as a reference to a piece of work, read the same way by the page (a chip) and by
// the server (the history index, src/entities.ts). Only the shape is decided here: whether a
// `#71` or a `feat/x` names something real is the server's answer, never this file's guess.
// No DOM, so the server imports it as it is.

/** A pull request or issue number written as `#71`, not inside a word or a URL fragment. */
export const NUMBER = /(^|[^\w/&#])#(\d{1,6})\b/g;
/** A GitHub pull request or issue page. */
export const GITHUB = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d+)/g;
/** The gh verbs that name a pull request or issue by number in a command a session ran. */
const GH_COMMAND = /\bgh\s+(?:pr|issue)\s+(?:view|checks|merge|diff|edit|comment|ready|review|close|reopen|checkout)\s+(\d+)\b/g;

/** A backticked token that could be a branch name or a worktree path: one word, no spaces. */
const TOKEN = /^[\w.@~/+-]{2,160}$/;

/** `gh:owner/repo#7` when the repo is known; a bare `gh:7` is a question the server answers only when one of the project's repos has that number. */
export const ghKey = (n, repo) => (repo ? `gh:${repo.toLowerCase()}#${Number(n)}` : `gh:${Number(n)}`);
/** A `pr:` field or a landing as a key: a GitHub link names its repo, `#7` or `7` does not. */
export const ghFieldKey = (value) => {
  const link = [...value.matchAll(GITHUB)][0];
  const bare = value.match(/^#?(\d+)$/);
  return link ? ghKey(link[2], link[1]) : bare ? ghKey(bare[1]) : null;
};
/** `branch:<repo label>#<name>` when the repo is known. Bare, it is a question, as a bare number is: a mission gives every repo it touches the same branch name. */
export const branchKey = (name, repo) => `branch:${repo ? `${repo}#` : ""}${name}`;
export const worktreeKey = (path) => `worktree:${path}`;
/** Where a session stood when it wrote a line: the branch and the folder, which the server reads as a branch and a worktree. */
export const checkoutKey = (branch, cwd) => `checkout:${branch}@${cwd}`;
/** An item is named by its bold title; backticks and stars are dress, not part of the name. */
export const itemName = (title) => title.replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
export const itemKey = (title) => `item:${itemName(title)}`;

/** A backticked token as the key it would be: a path is a worktree, anything else a branch. */
export const tokenKey = (token) => {
  if (!TOKEN.test(token)) return null;
  return token.startsWith("/") || token.startsWith("~/") || token.includes("worktrees/") ? worktreeKey(token.replace(/\/$/, "")) : branchKey(token);
};

/**
 * Every candidate key in a block of markdown as a session wrote it: numbers, GitHub links,
 * backticked tokens, bold titles. Fenced code is skipped, as the page skips it.
 */
export const refsIn = (markdown) => {
  const prose = markdown.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "");
  const keys = new Set([
    ...[...prose.matchAll(NUMBER)].map((m) => ghKey(m[2])),
    ...[...prose.matchAll(GITHUB)].map((m) => ghKey(m[2], m[1])),
  ]);
  for (const m of prose.matchAll(/`([^`\n]+)`/g)) {
    const key = tokenKey(m[1]);
    if (key) keys.add(key);
  }
  for (const m of prose.matchAll(/\*\*([^*\n]+?)\*\*/g)) keys.add(itemKey(m[1]));
  return [...keys];
};

/** The numbers a shell command names through gh, as keys, each with the repo its own `-R` names. */
export const commandRefs = (command) => command.split(/&&|\|\||[;|\n]/).flatMap((part) => {
  const repo = part.match(/(?:\s-R|\s--repo)[\s=]+([\w.-]+\/[\w.-]+)/)?.[1];
  return [...part.matchAll(GH_COMMAND)].map((m) => ghKey(m[1], repo));
});
