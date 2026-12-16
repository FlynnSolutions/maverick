/**
 * The entity index: which sessions have touched which piece of work (a pull request or issue, a
 * branch, a worktree, a checklist item), kept across sessions in
 * `~/.claude/session-console/entities.json` (Cory's call, 2026-11-30: a peek has to be fast on
 * its first open, not rebuilt from transcripts after every restart).
 *
 * It is a cache, never a source. Every fact in it is read from something else: the transcripts
 * Claude Code keeps (scanned incrementally, from the byte offset each file was last read to),
 * Maverick's session records, and the mission records. Delete the file and the next refresh
 * builds the same history; where it disagrees with those, they win.
 *
 * A transcript is only ever read forward, so what is kept is what it said: the key as written, a
 * bare `#7` included. Whether a key names something real, and what, is decided when it is read
 * (src/entity-facts.ts). Deciding it here would lose for good every mention made before the pull
 * request could be listed, or while gh was failing.
 */
import { mkdir, open, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { branchKey, checkoutKey, commandRefs, ghFieldKey, ghKey, refsIn, worktreeKey } from "../web/entity-refs.js";
import { underPath } from "./git.ts";
import type { Mission } from "./missions.ts";
import type { Project } from "./projects.ts";
import type { SessionRecord } from "./sessions.ts";
import { transcriptSlug } from "./transcript.ts";
import { systemLabel } from "./transcript-view.ts";

/** How one session touched one entity. `worked` means it ran there (its cwd, its branch, a PR it opened), not only named it. */
export interface Touch {
  first: string;
  last: string;
  /** Lines that named or worked on it. */
  n: number;
  worked: boolean;
  via: "transcript" | "record" | "mission";
  /** What to call the session when its transcript gives no title: a mission task, a record's loop. */
  label?: string;
  /** The mission that owns this touch, for the link. */
  mission?: string;
}

export interface SessionSeen {
  project: string;
  title?: string;
}

export interface EntityIndex {
  /** The shape of the keys. A file of another version is ignored and built again: 1 keyed a pull request by number alone. */
  version: 2;
  /** How far each transcript has been read, in bytes. */
  files: Record<string, number>;
  sessions: Record<string, SessionSeen>;
  /** project id → key as written → session key → touch. */
  entities: Record<string, Record<string, Record<string, Touch>>>;
}

export const emptyIndex = (): EntityIndex => ({ version: 2, files: {}, sessions: {}, entities: {} });

export const readIndex = async (file: string): Promise<EntityIndex> => {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as EntityIndex;
    return parsed.version === 2 ? parsed : emptyIndex();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return emptyIndex();
    throw new Error(`entity index ${file} is unreadable: ${(err as Error).message}`);
  }
};

/** Written whole and renamed into place, so a reader never sees half a file. */
export const writeIndex = async (file: string, index: EntityIndex): Promise<void> => {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(index)}\n`, { encoding: "utf8", mode: 0o600 }); // words from transcripts, as private as they are
  await rename(tmp, file);
};

const touch = (index: EntityIndex, project: string, key: string, session: string, t: string, how: Omit<Touch, "first" | "last" | "n">): void => {
  const byKey = (index.entities[project] ??= {});
  const bySession = (byKey[key] ??= {});
  const seen = bySession[session];
  if (!seen) {
    bySession[session] = { first: t, last: t, n: 1, ...how };
    return;
  }
  seen.n += 1;
  if (t < seen.first) seen.first = t;
  if (t > seen.last) seen.last = t;
  seen.worked ||= how.worked;
};

/** The project a working directory belongs to: the deepest registered path that holds it. */
const projectOfCwd = (projects: Project[], cwd: string): Project | undefined =>
  projects.filter((p) => underPath(cwd, p.path)).sort((a, b) => b.path.length - a.path.length)[0];

/** Text a person typed: what the harness put in their seat (reminders, summaries, command output) is not. */
const typed = (content: unknown): string[] => {
  const texts = typeof content === "string" ? [content] : Array.isArray(content) ? content.filter((p) => p?.type === "text" && typeof p.text === "string").map((p) => p.text as string) : [];
  return texts.filter((t) => !t.startsWith("<") && !systemLabel(t));
};

const CHUNK = 4 * 1024 * 1024;
/** Only these lines can carry a reference; the rest (tool results, request blobs, snapshots) are most of the bytes and are never parsed. */
const WORTH_PARSING = /^\{"(?:type":"(?:pr-link|ai-title)|parentUuid)/;

/**
 * Read one transcript from `from` to its last complete line, adding what it touched to `index`.
 * Returns the offset of the end of the last complete line, where the next read starts.
 */
export const scanTranscript = async (index: EntityIndex, path: string, from: number, projects: Project[]): Promise<number> => {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    let offset = from > size ? 0 : from;
    let carry = Buffer.alloc(0);
    const fileSession = basename(path, ".jsonl");
    for (let at = offset; at < size; at += CHUNK) {
      const chunk = Buffer.alloc(Math.min(CHUNK, size - at));
      await handle.read(chunk, 0, chunk.length, at);
      const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      let start = 0;
      for (let nl = buf.indexOf(10, start); nl !== -1; nl = buf.indexOf(10, start)) {
        if (nl > start && buf[start] === 0x7b) readLine(index, buf.toString("utf8", start, nl), fileSession, projects);
        start = nl + 1;
      }
      offset += start;
      carry = buf.subarray(start);
    }
    return offset;
  } finally {
    await handle.close();
  }
};

const readLine = (index: EntityIndex, line: string, fileSession: string, projects: Project[]): void => {
  if (!WORTH_PARSING.test(line) || line.includes('"tool_use_id"')) return;
  let entry: Record<string, unknown>;
  try {
    entry = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return; // a line Claude Code is still writing; the next scan starts before it
  }
  const session = typeof entry.sessionId === "string" ? entry.sessionId : fileSession;
  if (entry.type === "ai-title") {
    const seen = index.sessions[session];
    if (seen && typeof entry.aiTitle === "string") seen.title = entry.aiTitle;
    return;
  }
  const t = typeof entry.timestamp === "string" ? entry.timestamp : "";
  if (entry.type === "pr-link") {
    const seen = index.sessions[session];
    if (seen && t && typeof entry.prNumber === "number") touch(index, seen.project, ghKey(entry.prNumber, typeof entry.prRepository === "string" ? entry.prRepository : undefined), session, t, { worked: true, via: "transcript" });
    return;
  }
  const cwd = typeof entry.cwd === "string" ? entry.cwd : "";
  const project = cwd ? projectOfCwd(projects, cwd) : undefined;
  if (!project || !t || (entry.type !== "user" && entry.type !== "assistant")) return;
  index.sessions[session] ??= { project: project.id };
  const hit = (key: string, worked: boolean) => touch(index, project.id, key, session, t, { worked, via: "transcript" });
  if (typeof entry.gitBranch === "string") hit(checkoutKey(entry.gitBranch, cwd), true);
  const message = entry.message as { content?: unknown } | undefined;
  if (entry.type === "user") for (const text of typed(message?.content)) for (const k of refsIn(text)) hit(k, false);
  if (entry.type === "assistant" && Array.isArray(message?.content)) {
    for (const part of message.content as Array<{ type?: string; text?: string; name?: string; input?: { command?: unknown } }>) {
      if (part.type === "text" && part.text) for (const k of refsIn(part.text)) hit(k, false);
      else if (part.type === "tool_use" && part.name === "Bash" && typeof part.input?.command === "string") for (const k of commandRefs(part.input.command)) hit(k, true);
    }
  }
};

/** Every transcript that could belong to a registered project: its own folder and its worktrees' (`<slug>-...`). */
export const transcriptFiles = async (projectsDir: string, projects: Project[]): Promise<string[]> => {
  const slugs = projects.map((p) => transcriptSlug(p.path));
  const dirs = (await readdir(projectsDir, { withFileTypes: true }).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return []; throw err; }))
    .filter((d) => d.isDirectory() && slugs.some((s) => d.name === s || d.name.startsWith(`${s}-`)));
  const files = await Promise.all(dirs.map(async (d) =>
    (await readdir(join(projectsDir, d.name))).filter((n) => n.endsWith(".jsonl")).map((n) => join(projectsDir, d.name, n))));
  return files.flat().sort();
};

/**
 * What Maverick's own records say, rebuilt whole on every refresh so a record that changed or
 * went away is never stale here: a session record's worktree and pull request, and every mission
 * task's branch and worktree, and every mission repo's branch, integration worktree and landing.
 */
export const recordTouches = (index: EntityIndex, projects: Project[], records: SessionRecord[], missions: Mission[]): void => {
  for (const byKey of Object.values(index.entities)) {
    for (const [key, bySession] of Object.entries(byKey)) {
      for (const [s, t] of Object.entries(bySession)) if (t.via !== "transcript") delete bySession[s];
      if (!Object.keys(bySession).length) delete byKey[key];
    }
  }
  const byId = (id?: string) => projects.find((p) => p.id === id || p.name === id);
  const add = (project: Project, key: string | null | undefined, session: string, t: string | undefined, how: Omit<Touch, "first" | "last" | "n">) => {
    if (key && t) touch(index, project.id, key, session, t, how);
  };
  for (const r of records) {
    const project = byId(r.project);
    if (!project) continue;
    const how = { worked: true, via: "record" as const, label: r.loop };
    add(project, r.worktree && worktreeKey(r.worktree), `record:${r.id}`, r.ended ?? r.started, how);
    add(project, r.pr && ghFieldKey(r.pr), `record:${r.id}`, r.ended ?? r.started, how);
  }
  for (const m of missions) {
    const project = byId(m.project);
    if (!project) continue;
    const lead = m.lead?.sessionId ?? `mission:${m.id}`;
    const at = m.finished ?? m.approved ?? m.created;
    for (const repo of m.repos) {
      const how = { worked: true, via: "mission" as const, label: `${m.name} · Strike Lead`, mission: m.id };
      add(project, branchKey(repo.branch, repo.label), lead, at, how);
      add(project, worktreeKey(repo.integration), lead, at, how);
      add(project, repo.landed && ghFieldKey(repo.landed), lead, at, how);
    }
    for (const task of m.milestones.flatMap((x) => x.tasks)) {
      const session = task.sessionId ?? (task.claudeId ? `claude:${task.claudeId}` : null);
      if (!session) continue;
      const how = { worked: true, via: "mission" as const, label: `${m.name} · ${task.title}`, mission: m.id };
      add(project, task.branch && branchKey(task.branch, task.repo), session, task.ended ?? task.started, how);
      add(project, task.worktree && worktreeKey(task.worktree), session, task.ended ?? task.started, how);
    }
  }
};

export interface RefreshInput {
  file: string;
  projectsDir: string;
  projects: Project[];
  records: SessionRecord[];
  missions: Mission[];
}

/** Read every transcript forward from where it was left, rebuild the records' part, and write the file. */
export const refreshIndex = async (input: RefreshInput, index: EntityIndex): Promise<EntityIndex> => {
  for (const path of await transcriptFiles(input.projectsDir, input.projects)) {
    index.files[path] = await scanTranscript(index, path, index.files[path] ?? 0, input.projects);
  }
  recordTouches(index, input.projects, input.records, input.missions);
  await writeIndex(input.file, index);
  return index;
};

export interface SessionTouch extends Touch {
  session: string;
  title?: string;
}

/** Every session that touched any of `keys` in `project`, one row each, newest first. */
export const touchesOf = (index: EntityIndex, project: string, keys: Iterable<string>): SessionTouch[] => {
  const by = new Map<string, SessionTouch>();
  for (const key of keys) for (const [session, t] of Object.entries(index.entities[project]?.[key] ?? {})) {
    const row = by.get(session);
    if (!row) { by.set(session, { ...t, session, title: index.sessions[session]?.title }); continue; }
    row.n += t.n;
    row.worked ||= t.worked;
    if (t.first < row.first) row.first = t.first;
    if (t.last > row.last) row.last = t.last;
    row.label ??= t.label;
    row.mission ??= t.mission;
  }
  return [...by.values()].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
};
