/**
 * Session console: a local HTTP server over one project's markdown trackers, its Claude
 * sessions (with embedded terminals to work in them), and its live repo signals. The UI in
 * web/ is plain static files talking to /api/*, so the same page runs in a browser today
 * and inside an Electron window later, where this file becomes the main process.
 *
 * Run: node server.ts   (Node 22.18+ strips the types itself; no build, no dependencies)
 */
import { execFile } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { watch, type FSWatcher } from "node:fs";
import { appendFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { config } from "./src/config.ts";
import { aboutOf } from "./src/about.ts";
import { backgroundAgents, claudeArgs, commitFile, spawnBackgroundAgent, stopAgent } from "./src/git.ts";
import { liveCache, liveSignals, readRegistrySessions } from "./src/live.ts";
import { addProject, chooseFolder, projectById, readProjects, removeProject, type Project } from "./src/projects.ts";
import { assignParent, auditView, createParent, recordDecision, runAudit, sweep } from "./src/audits.ts";
import { releasesFor, writeSlot, type ReleaseSlot, type SlotName } from "./src/releases.ts";
import { defaultWindow, markDay, occurrences, readSchedule, setCadence, type Cadence, type DayAction } from "./src/ship-schedule.ts";
import { createShip, listShips, readShip, runStep, sweepShips, updateStep, type StepStatus } from "./src/ships.ts";
import { abandonMission, acceptTask, answerLead, approveMission, closeMission, landAgain, ledgerPath, listMissions, markReading, missionPath, missionQuestions, missionReport, missionView, openLeadTerminal, readMission, pauseMission, previewPlan, recordWalkthrough, releaseMilestone, resumeMission, retryTask, sayToStrikeLead, startMission, summarizeMission, sweepMissions, sweepSoon, tidyWorktrees, watchEndings, workspaceMissions, type WalkthroughPatch, type WorkspaceMission, markReadings } from "./src/missions.ts";
import { CAG_TOOLS, brainstormPrompt, commitPlanFields, planFileFor, planOf, planPrompt } from "./src/plans.ts";
import { approveBreakdown, listBrainstorms, proposeItems } from "./src/breakdowns.ts";
import { themeFor } from "./src/theme.ts";
import { builtInWorkflows, choiceOf, templatesFor, workflowOf } from "./src/workflows.ts";
import { usage } from "./src/usage.ts";
import { readTranscript, transcriptPath } from "./src/transcript-view.ts";
import { focusApp, parentChain, processHome } from "./src/processes.ts";
import { liveUsage } from "./src/claude-usage.ts";
import { sendToSession } from "./src/peer.ts";
import { glance } from "./src/transcript.ts";
import { peekCard, peekFull, refreshEntities, resolveRefs } from "./src/entity-facts.ts";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { readSessions, sessionsForProject, writeSession, type SessionRecord } from "./src/sessions.ts";
import { addPending, createFormation, deleteFormation, listFormations, resolvePending, updateFormation } from "./src/formations.ts";
import { readNames, setName } from "./src/names.ts";
import { closeTerminal, listTerminals, openTerminal, resize, subscribe, writeInput } from "./src/terminal.ts";
import { addGroup, applyEdit, applyMove, deleteGroup, newItem, parseTracker, removeItem, renameGroup, StaleMoveError, type MoveRequest } from "./src/trackers.ts";

const run = promisify(execFile);
const serverRoot = dirname(fileURLToPath(import.meta.url));
const webRoot = join(serverRoot, "web");
const about = aboutOf(serverRoot);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

/* ---------- access from the LAN ---------- */

let accessKey = "";
const loadKey = async (): Promise<string> => {
  try {
    accessKey = (await readFile(config.keyFile, "utf8")).trim();
  } catch {
    accessKey = randomBytes(18).toString("base64url");
    await mkdir(join(config.keyFile, ".."), { recursive: true });
    await writeFile(config.keyFile, `${accessKey}\n`, { mode: 0o600 });
  }
  return accessKey;
};
const lanAddress = (): string | undefined => {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) if (net.family === "IPv4" && !net.internal) return net.address;
  }
  return undefined;
};
const isLoopback = (addr: string | undefined): boolean => !addr || addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
/** Non-loopback clients must present the key once (`?key=`), which sets a cookie for the rest. */
const authorised = (req: IncomingMessage, url: URL, res: ServerResponse): boolean => {
  if (isLoopback(req.socket.remoteAddress)) return true;
  const cookie = (req.headers.cookie ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith("console_key="))?.slice("console_key=".length);
  if (cookie === accessKey) return true;
  if (url.searchParams.get("key") === accessKey) {
    res.setHeader("set-cookie", `console_key=${accessKey}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`);
    return true;
  }
  return false;
};

const sendJson = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
};

const readBodyBytes = async (req: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

const readJson = async <T>(req: IncomingMessage): Promise<T> => {
  const raw = (await readBodyBytes(req)).toString("utf8");
  return (raw ? JSON.parse(raw) : {}) as T;
};

const requireProject = async (url: URL): Promise<Project> => {
  const id = url.searchParams.get("project");
  if (!id) throw new Error("project query parameter is required");
  return projectById(id);
};

/* ---------- board ---------- */

/** One `git blame` per tracker file gives the commit date of every line: when an item's bullet last changed. Cached by mtime. */
const blameCache = new Map<string, { mtimeMs: number; dates: Map<number, string> }>();
const lineDates = async (filePath: string): Promise<Map<number, string>> => {
  const { mtimeMs } = await stat(filePath);
  const hit = blameCache.get(filePath);
  if (hit && hit.mtimeMs === mtimeMs) return hit.dates;
  const dates = new Map<number, string>();
  try {
    const { stdout } = await run("git", ["blame", "--porcelain", "--", filePath], { cwd: dirname(filePath), maxBuffer: 64 * 1024 * 1024 });
    let line = 0;
    let time = "";
    for (const row of stdout.split("\n")) {
      const head = row.match(/^[0-9a-f]{40} \d+ (\d+)/);
      if (head) line = Number(head[1]);
      else if (row.startsWith("author-time ")) time = new Date(Number(row.slice(12)) * 1000).toISOString().slice(0, 10);
      else if (row.startsWith("\t")) dates.set(line, time);
    }
  } catch (err) {
    console.error(`blame failed for ${filePath}:`, (err as Error).message);
  }
  blameCache.set(filePath, { mtimeMs, dates });
  return dates;
};

const board = async (project: Project) =>
  Promise.all(
    project.trackers.map(async (tracker, index) => {
      // A plan the CAG set since the last read is committed here, the way every drag is.
      await commitPlanFields(tracker.path).catch((err: Error) => console.error(`committing plan fields in ${tracker.path}:`, err.message));
      const text = await readFile(tracker.path, "utf8");
      const parsed = parseTracker(text);
      const dates = await lineDates(tracker.path);
      for (const section of parsed.sections) for (const group of section.groups) for (const item of group.items) {
        item.lineDate = dates.get(item.start + 1);
        const plan = await planOf(project, tracker.path, item);
        item.planFile = plan.file;
        item.planned = plan.planned;
        // The rule at the door holds on the roadmap and in progress; the backlog stays free-form.
        item.unplanned = !plan.planned && !item.checked && (section.column === "priority" || section.column === "in-progress");
      }
      return { index, label: tracker.label, path: tracker.path, ...parsed };
    }),
  );

interface RenameBody {
  project: string;
  tracker: number;
  heading: string;
  oldName: string;
  newName: string;
}

const renameGroupIn = async (body: RenameBody): Promise<{ commit: string }> => {
  const project = await projectById(body.project);
  const tracker = project.trackers[body.tracker];
  if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
  const newName = body.newName.trim();
  if (!newName || newName.includes("\n")) throw new Error("a group name is one non-empty line");
  const after = renameGroup(await readFile(tracker.path, "utf8"), body.heading, body.oldName, newName);
  await writeFile(tracker.path, after, "utf8");
  return { commit: await commitFile(tracker.path, `console: rename group "${body.oldName}" to "${newName}"`) };
};

interface MoveBody extends MoveRequest {
  project: string;
  tracker: number;
}

const move = async (body: MoveBody): Promise<{ commit: string }> => {
  const project = await projectById(body.project);
  const tracker = project.trackers[body.tracker];
  if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
  const before = await readFile(tracker.path, "utf8");
  const after = applyMove(before, body);
  await writeFile(tracker.path, after, "utf8");
  const title = body.itemFirstLine.match(/\*\*(.+?)\*\*/)?.[1] ?? body.itemFirstLine.slice(2, 60);
  const where = body.targetGroup ? `${body.targetHeading} / ${body.targetGroup}` : body.targetHeading;
  const commit = await commitFile(tracker.path, `console: move "${title}" to ${where} #${body.targetIndex + 1}`);
  return { commit };
};

interface GroupBody {
  project: string;
  tracker: number;
  heading: string;
  name: string;
}

const createGroup = async (body: GroupBody): Promise<{ commit: string }> => {
  const project = await projectById(body.project);
  const tracker = project.trackers[body.tracker];
  if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
  const name = body.name.trim();
  if (!name || name.includes("\n")) throw new Error("a group name is one non-empty line");
  const after = addGroup(await readFile(tracker.path, "utf8"), body.heading, name);
  await writeFile(tracker.path, after, "utf8");
  return { commit: await commitFile(tracker.path, `console: add group "${name}" under ${body.heading}`) };
};

interface NewItemBody extends GroupBody {
  title: string;
}

const createItem = async (body: NewItemBody): Promise<{ commit: string }> => {
  const project = await projectById(body.project);
  const tracker = project.trackers[body.tracker];
  if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
  const after = newItem(await readFile(tracker.path, "utf8"), body.heading, body.name, body.title);
  await writeFile(tracker.path, after, "utf8");
  return { commit: await commitFile(tracker.path, `console: add "${body.title.trim()}" under ${body.name ? `${body.heading} / ${body.name}` : body.heading}`) };
};

interface EditBody {
  project: string;
  tracker: number;
  itemStart: number;
  itemFirstLine: string;
  body: string;
}

const editItem = async (body: EditBody): Promise<{ commit: string }> => {
  const project = await projectById(body.project);
  const tracker = project.trackers[body.tracker];
  if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
  const after = applyEdit(await readFile(tracker.path, "utf8"), body.itemStart, body.itemFirstLine, body.body);
  await writeFile(tracker.path, after, "utf8");
  const title = body.body.split("\n")[0].match(/\*\*(.+?)\*\*/)?.[1] ?? body.body.slice(2, 60);
  return { commit: await commitFile(tracker.path, `console: edit "${title}"`) };
};

/* ---------- sessions and terminals ---------- */

/** One item in one tracker, resolved against the file when acted on, so a stale board cannot act on the wrong line. */
interface ItemRef {
  tracker: number;
  itemStart: number;
  itemFirstLine: string;
}

interface OpenTerminalBody {
  project: string;
  /** attach a background agent, resume an interactive session, start a fresh claude, spawn a task agent and attach it, open a plain shell, or sit the CAG down. */
  kind: "attach" | "resume" | "new" | "spawn" | "shell" | "cag";
  id?: string;
  sessionId?: string;
  title?: string;
  prompt?: string;
  /** Working directory for a fresh session; must sit inside the project (a worktree, say). */
  cwd?: string;
  /** An audit parent's record id; a supervised task session is audited when it finishes. */
  parent?: string;
  /** The item a spawn is on, or the item the CAG plans. */
  item?: ItemRef;
  /** For the CAG without an item: the topic of a brainstorm. */
  topic?: string;
  cols?: number;
  rows?: number;
}

const spawnPrompt = (project: Project, title: string, body: string, trackerPath: string): string =>
  [
    `You are a develop session for the project at ${project.path}. Your one loop is: ${title}.`,
    `Follow the "Session discipline" section of ~/.claude/CLAUDE.md: work only this loop, park tangents as one line in the tracker, and end with one line saying whether the loop closed and where the handoff lives.`,
    `The item, verbatim from ${trackerPath}:`,
    "",
    body,
    "",
    `When the loop closes, update that item in the tracker (mark it done or record the handoff) and commit the tracker file alone.`,
  ].join("\n");

/**
 * Which of Maverick's own ptys each registry session is running inside, keyed by session id.
 * A session whose ancestry includes one of our pty bridges lives in a terminal the console
 * owns: it can be typed into directly, and a formation that started it recognises it here.
 */
const terminalsBySession = async (registry: { pid: number; sessionId: string }[]): Promise<Map<string, string>> => {
  const bridges = new Map(listTerminals().filter((t) => t.pid && t.exitCode === null).map((t) => [t.pid as number, t.id]));
  if (!bridges.size) return new Map();
  const found = await Promise.all(registry.map(async (s) => {
    const id = (await parentChain(s.pid)).map((pid) => bridges.get(pid)).find(Boolean);
    return id ? ([s.sessionId, id] as const) : null;
  }));
  return new Map(found.filter(Boolean) as (readonly [string, string])[]);
};

const itemAt = async (project: Project, ref: ItemRef) => {
  const tracker = project.trackers[ref.tracker];
  if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${ref.tracker}`);
  const item = parseTracker(await readFile(tracker.path, "utf8")).sections.flatMap((s) => s.groups.flatMap((g) => g.items)).find((i) => i.start === ref.itemStart);
  if (!item || item.firstLine !== ref.itemFirstLine) throw new StaleMoveError(`line ${ref.itemStart + 1} is no longer "${ref.itemFirstLine}"; reload the board`);
  return { tracker, item };
};

const openTerminalFor = async (body: OpenTerminalBody) => {
  const project = await projectById(body.project);
  const size = { cols: body.cols ?? 120, rows: body.rows ?? 36 };
  switch (body.kind) {
    case "attach": {
      if (!body.id) throw new Error("attach needs id");
      return openTerminal(body.title ?? `attach ${body.id}`, ["claude", "attach", body.id], project.path, size.cols, size.rows, body.id);
    }
    case "resume": {
      if (!body.sessionId) throw new Error("resume needs sessionId");
      return openTerminal(body.title ?? `resume ${body.sessionId.slice(0, 8)}`, ["claude", "--resume", body.sessionId], project.path, size.cols, size.rows);
    }
    case "new": {
      const cwd = body.cwd ?? project.path;
      if (cwd !== project.path && !cwd.startsWith(`${project.path}/`)) throw new Error(`cwd ${cwd} is outside the project`);
      return openTerminal(body.title ?? `claude · ${project.name}`, ["claude"], cwd, size.cols, size.rows);
    }
    case "shell": {
      // A terminal with no Claude in it. The point of the console is not only to watch sessions
      // but to be somewhere you can work, and every other kind here execs claude.
      const cwd = body.cwd ?? project.path;
      if (cwd !== project.path && !cwd.startsWith(`${project.path}/`)) throw new Error(`cwd ${cwd} is outside the project`);
      const shell = config.shell;
      // A login shell, so it is the same environment the user's own terminal gives them.
      return openTerminal(body.title ?? shell.split("/").pop() ?? "shell", [shell, "-l"], cwd, size.cols, size.rows, undefined, "shell");
    }
    case "cag": {
      // The project level's boundary is its tool list, enforced by the CLI rather than asked for
      // in the prompt (decisions M5): it reads, writes and searches, and runs nothing.
      if (body.item) {
        const { tracker, item } = await itemAt(project, body.item);
        return openTerminal(`CAG · plan: ${item.title.slice(0, 50)}`, ["claude", ...claudeArgs({ prompt: planPrompt(project, tracker.path, item, planFileFor(tracker.path, item)), tools: CAG_TOOLS })], project.path, size.cols, size.rows, undefined, "cag");
      }
      if (!body.topic?.trim()) throw new Error("the CAG plans an item or brainstorms a topic");
      return openTerminal(`CAG · ${body.topic.trim().slice(0, 60)}`, ["claude", ...claudeArgs({ prompt: brainstormPrompt(project, body.topic.trim()), tools: CAG_TOOLS })], project.path, size.cols, size.rows, undefined, "cag");
    }
    case "spawn": {
      if (!body.item) throw new Error("spawn needs the item it is on");
      const { tracker, item } = await itemAt(project, body.item);
      // The page asks first, but the page is not the guard: a session spawned on an item without a
      // plan is building from a bullet, which is how a session builds the wrong thing well.
      if (!(await planOf(project, tracker.path, item)).planned) throw new Error(`"${item.title}" has no plan: a plan: field naming a real file. Plan it first.`);
      const title = item.title.slice(0, 80);
      const id = await spawnBackgroundAgent(project.path, title, spawnPrompt(project, title, item.body, tracker.path));
      await writeSession(config.sessionsDir, {
        id: `bg-${id}`,
        role: "develop",
        loop: title,
        status: "open",
        started: new Date().toISOString(),
        project: project.id,
        claudeId: id,
        ...(body.parent ? { parent: body.parent } : {}),
      });
      return openTerminal(title, ["claude", "attach", id], project.path, size.cols, size.rows, id);
    }
    default:
      throw new Error(`unknown terminal kind "${String(body.kind)}"`);
  }
};

/* ---------- server-sent events ---------- */

/**
 * One scaffold for every stream: a watcher on the file is the fast path and a slow poll catches
 * what fs.watch misses (a file replaced rather than written in place). `next` returns what to
 * send, or nothing when nothing changed. The close is listened for before the first flush, so a
 * client gone during it cannot leave the timers running for the life of the process.
 */
const eventStream = <T>(req: IncomingMessage, res: ServerResponse, on: { file: string; every: number; ping?: number; next: () => Promise<T | undefined> }): void => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  let sending = false;
  const flush = async () => {
    if (sending || res.writableEnded) return;
    sending = true;
    try {
      const payload = await on.next();
      if (payload !== undefined && !res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      /* the file may not exist yet, or was caught mid-write; the next tick tries again */
    } finally {
      sending = false;
    }
  };
  let watcher: FSWatcher | null = null;
  try {
    watcher = watch(on.file, () => void flush());
  } catch {
    /* no file to watch yet: the poll carries it */
  }
  const backstop = setInterval(() => void flush(), on.every);
  const ping = on.ping ? setInterval(() => { if (!res.writableEnded) res.write(": ping\n\n"); }, on.ping) : undefined;
  req.on("close", () => {
    clearInterval(backstop);
    clearInterval(ping);
    watcher?.close();
  });
  void flush();
};

/* ---------- static ---------- */

const serveStatic = async (pathname: string, res: ServerResponse): Promise<void> => {
  const rel = pathname === "/" ? "/index.html" : pathname;
  const file = normalize(join(webRoot, rel));
  if (!file.startsWith(webRoot)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      res.writeHead(404).end("not found");
      return;
    }
    throw err;
  }
};

/* ---------- routing ---------- */

const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const { method } = req;
  const path = url.pathname;
  if (!authorised(req, url, res)) {
    res.writeHead(401, { "content-type": "text/plain; charset=utf-8" }).end("this console needs its access key: open the link from the Workspace view on the desktop");
    return;
  }
  if (method === "GET" && path === "/api/usage") return sendJson(res, 200, await usage(url.searchParams.has("refresh")));
  if (method === "GET" && path === "/api/about") return sendJson(res, 200, about);
  // Claude's own view of the plan's windows, from the endpoint behind the CLI's /usage command.
  if (method === "GET" && path === "/api/usage/live") return sendJson(res, 200, await liveUsage(url.searchParams.has("refresh")));
  // Plan limits are not stored anywhere by Claude Code; the widget keeps what Cory enters.
  if (path === "/api/usage/limits") {
    const file = join(config.projectsFile, "..", "usage-limits.json");
    if (method === "POST") {
      await writeFile(file, `${JSON.stringify(await readJson<Record<string, unknown>>(req), null, 2)}\n`, "utf8");
    }
    let limits: Record<string, unknown> = {};
    try {
      limits = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    } catch {
      /* none saved yet */
    }
    return sendJson(res, 200, limits);
  }
  // Every Claude session on the machine, for the command center: interactive (registry), background (claude agents), our records.
  if (method === "GET" && path === "/api/sessions/all") {
    const projects = await readProjects();
    const registry = await readRegistrySessions();
    const inTerminal = await terminalsBySession(registry);
    const enriched = await Promise.all(registry.map(async (s) => {
      const terminalId = inTerminal.get(s.sessionId);
      return { ...s, ...(await processHome(s.pid)), ...(await glance(s.cwd, s.sessionId)), ...(terminalId ? { terminalId } : {}) };
    }));
    const bg = (await Promise.all(projects.map((p) => backgroundAgents(p.path).catch(() => [])))).flat();
    const seen = new Set<string>();
    const agents = bg.filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
    // Shells have no registry session behind them, so the page would never hear about them.
    const shells = listTerminals().filter((t) => t.kind === "shell");
    const records = await readSessions(config.sessionsDir);
    const states = new Map(agents.map((a) => [a.id, a.state ?? ""]));
    const projectOf = (cwd: string) => projects.find((p) => cwd === p.path || cwd.startsWith(`${p.path}/`))?.id ?? null;
    const background = await Promise.all(agents.map(async (a) => ({ ...a, ...(await glance(a.cwd, a.sessionId)), project: projectOf(a.cwd) })));
    return sendJson(res, 200, {
      projects: projects.map((p) => ({ id: p.id, name: p.name, path: p.path })),
      // The names Cory gave sessions here. Applied by the page, so one place decides precedence.
      names: await readNames(),
      interactive: enriched.map((s) => ({ ...s, project: projectOf(s.cwd) })),
      background,
      shells: shells.map((t) => ({ ...t, project: projectOf(t.cwd) })),
      records: await Promise.all(records.map(async (r) => ({ ...r, auditView: await auditView(r, states) }))),
    });
  }
  if (method === "GET" && path === "/api/transcript") {
    const cwd = url.searchParams.get("cwd");
    const sessionId = url.searchParams.get("session");
    if (!cwd || !sessionId) throw new Error("transcript needs cwd and session");
    return sendJson(res, 200, await readTranscript(cwd, sessionId, Number(url.searchParams.get("from") ?? 0)));
  }
  /**
   * The same transcript, pushed instead of asked for. Claude Code appends a line per message
   * block as it goes, so the data was always live; what lagged was the page asking every 2.5
   * seconds. The file is watched and new events go out as they land, with a slow interval behind
   * it because fs.watch can miss an event and a pane that silently stops updating is worse than
   * a poll. The response is the same shape the polling endpoint returns.
   */
  if (method === "GET" && path === "/api/transcript/stream") {
    const cwd = url.searchParams.get("cwd");
    const sessionId = url.searchParams.get("session");
    if (!cwd || !sessionId) throw new Error("transcript stream needs cwd and session");
    let offset = Number(url.searchParams.get("from") ?? 0);
    eventStream(req, res, {
      file: transcriptPath(cwd, sessionId),
      every: 2500,
      next: async () => {
        const page = await readTranscript(cwd, sessionId, offset);
        offset = page.offset;
        return page.events.length || page.title ? page : undefined;
      },
    });
    return;
  }
  // Which references in a rendered page name real work: the page asks once per render, and what
  // is not in the answer stays plain text.
  if (method === "POST" && path === "/api/entity/resolve") {
    const body = await readJson<{ project: string; refs: string[] }>(req);
    if (!Array.isArray(body.refs)) throw new Error("resolve needs refs");
    return sendJson(res, 200, await resolveRefs(await projectById(body.project), body.refs.slice(0, 500).map(String)));
  }
  // One reference's card (from the index), or with `full` its breakdown (gh and git on top).
  if (method === "GET" && path === "/api/entity") {
    const project = await requireProject(url);
    const ref = url.searchParams.get("ref");
    if (!ref) throw new Error("entity needs ref");
    const peek = url.searchParams.has("full") ? await peekFull(project, ref) : await peekCard(project, ref);
    if (!peek) return sendJson(res, 404, { error: `nothing in ${project.name} is ${ref}` });
    return sendJson(res, 200, peek);
  }
  // What every mission asks, for the shell's notification poll: no sweep, no git, so a poll every
  // few seconds costs a record read per mission and nothing else.
  if (method === "GET" && path === "/api/questions") {
    return sendJson(res, 200, { missions: await missionQuestions(await requireProject(url)) });
  }
  if (method === "GET" && path === "/api/workspace") {
    // With a project it also carries that project's missions, each with what it asks and its
    // merged diff, swept first the way the mission list is.
    let missions: WorkspaceMission[] | undefined;
    if (url.searchParams.get("project")) {
      const project = await requireProject(url);
      await sweepMissions(project).catch((err: Error) => console.error(`mission sweep for ${project.name}:`, err.message));
      missions = await workspaceMissions(project);
    }
    return sendJson(res, 200, { ...(missions ? { missions } : {}) });
  }
  if (method === "POST" && path === "/api/remove") {
    const body = await readJson<{ project: string; tracker: number; itemStart: number; itemFirstLine: string; reason: string }>(req);
    const project = await projectById(body.project);
    const tracker = project.trackers[body.tracker];
    if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
    if (!body.reason?.trim()) throw new Error("a reason is required");
    try {
      const after = removeItem(await readFile(tracker.path, "utf8"), body.itemStart, body.itemFirstLine, body.reason);
      await writeFile(tracker.path, after, "utf8");
      const title = body.itemFirstLine.match(/\*\*(.+?)\*\*/)?.[1] ?? body.itemFirstLine.slice(2, 60);
      return sendJson(res, 200, { commit: await commitFile(tracker.path, `console: remove "${title}" (${body.reason.slice(0, 60)})`) });
    } catch (err) {
      if (err instanceof StaleMoveError) return sendJson(res, 409, { error: err.message });
      throw err;
    }
  }
  const termMatch = path.match(/^\/api\/terminals\/([^/]+)(?:\/(stream|input|resize))?$/);

  if (method === "GET" && path === "/api/projects") {
    const projects = await readProjects();
    return sendJson(res, 200, await Promise.all(projects.map(async (p) => ({ ...p, theme: await themeFor(p.path) }))));
  }
  if (method === "POST" && path === "/api/projects/import") {
    const folder = await chooseFolder();
    if (!folder) return sendJson(res, 200, { cancelled: true });
    return sendJson(res, 200, await addProject(folder));
  }
  if (method === "POST" && path === "/api/projects") {
    const body = await readJson<{ path: string; name?: string }>(req);
    return sendJson(res, 200, await addProject(body.path, body.name));
  }
  if (method === "DELETE" && path.startsWith("/api/projects/")) {
    await removeProject(decodeURIComponent(path.slice("/api/projects/".length)));
    return sendJson(res, 200, { ok: true });
  }

  if (method === "GET" && path === "/api/board") return sendJson(res, 200, await board(await requireProject(url)));
  if (method === "GET" && path === "/api/live") {
    return sendJson(res, 200, await liveSignals(await requireProject(url), url.searchParams.has("refresh")));
  }
  if (method === "GET" && path === "/api/releases") {
    return sendJson(res, 200, await releasesFor(await requireProject(url), url.searchParams.has("refresh")));
  }
  if (method === "GET" && path === "/api/sessions") {
    const project = await requireProject(url);
    const records = await sessionsForProject(config.sessionsDir, project.id, project.name);
    const live = await liveSignals(project);
    const states = new Map(live.backgroundAgents.map((a) => [a.id, a.state ?? ""]));
    return sendJson(res, 200, await Promise.all(records.map(async (r) => ({ ...r, auditView: await auditView(r, states) }))));
  }
  if (method === "POST" && path === "/api/audit-parents") {
    const body = await readJson<{ project: string; name: string }>(req);
    return sendJson(res, 200, await createParent(await projectById(body.project), body.name));
  }
  const sessionAction = path.match(/^\/api\/sessions\/([^/]+)\/(parent|audit|decision)$/);
  if (method === "POST" && sessionAction) {
    const [, id, action] = sessionAction;
    if (action === "parent") return sendJson(res, 200, await assignParent(id, (await readJson<{ parent: string | null }>(req)).parent));
    if (action === "audit") return sendJson(res, 200, await runAudit(await requireProject(url), id));
    if (action === "decision") {
      await recordDecision(id, (await readJson<{ decision: "accepted" | "rejected" }>(req)).decision);
      return sendJson(res, 200, { ok: true });
    }
  }
  if (method === "POST" && path === "/api/move") {
    try {
      return sendJson(res, 200, await move(await readJson<MoveBody>(req)));
    } catch (err) {
      if (err instanceof StaleMoveError) return sendJson(res, 409, { error: err.message });
      throw err;
    }
  }

  if (method === "POST" && path === "/api/items") return sendJson(res, 200, await createItem(await readJson<NewItemBody>(req)));
  if (method === "POST" && path === "/api/groups") return sendJson(res, 200, await createGroup(await readJson<GroupBody>(req)));
  if (method === "POST" && path === "/api/groups/rename") return sendJson(res, 200, await renameGroupIn(await readJson<RenameBody>(req)));
  if (method === "DELETE" && path === "/api/groups") {
    const body = await readJson<GroupBody>(req);
    const project = await projectById(body.project);
    const tracker = project.trackers[body.tracker];
    if (!tracker) throw new Error(`project "${project.id}" has no tracker at index ${body.tracker}`);
    await writeFile(tracker.path, deleteGroup(await readFile(tracker.path, "utf8"), body.heading, body.name), "utf8");
    return sendJson(res, 200, { commit: await commitFile(tracker.path, `console: delete empty group "${body.name}"`) });
  }
  if (method === "GET" && path === "/api/ships") return sendJson(res, 200, await listShips((await requireProject(url)).id));
  if (method === "POST" && path === "/api/ships") {
    const body = await readJson<{ project: string; version: string }>(req);
    if (!/^\d+\.\d+\.\d+$/.test(body.version)) throw new Error(`version must look like 1.9.0, got "${body.version}"`);
    return sendJson(res, 200, await createShip(await projectById(body.project), body.version));
  }
  const shipStep = path.match(/^\/api\/ships\/([^/]+)\/steps\/([^/]+)(?:\/(run))?$/);
  if (shipStep) {
    const project = await requireProject(url);
    const [, version, stepId, action] = shipStep;
    if (method === "POST" && action === "run") return sendJson(res, 200, await runStep(project, version, stepId));
    if (method === "POST" && !action) return sendJson(res, 200, await updateStep(project, version, stepId, await readJson<{ status?: StepStatus; notes?: string; checks?: Record<string, { done: boolean; label?: string; at?: string }>; walkthrough?: { doc: string; key: string; total: number; answered: number; verdicts: Record<string, string>; updatedAt: string } }>(req)));
  }
  if (method === "GET" && path.startsWith("/api/ships/")) {
    const project = await requireProject(url);
    await sweepShips(project);
    return sendJson(res, 200, await readShip(project.id, decodeURIComponent(path.slice("/api/ships/".length))));
  }
  // Missions: a bounded effort run by a Strike Lead. Nothing here spawns a Wingman before /approve.
  // The brainstorms and where each stands; the proposer is a background CAG; the approve writes the tracker.
  if (method === "GET" && path === "/api/brainstorms") return sendJson(res, 200, await listBrainstorms(await requireProject(url)));
  if (method === "POST" && path === "/api/brainstorms/propose") {
    const body = await readJson<{ project: string; file: string; tracker?: number }>(req);
    return sendJson(res, 200, await proposeItems(await projectById(body.project), body.file, body.tracker ?? 0));
  }
  if (method === "POST" && path === "/api/brainstorms/approve") {
    const body = await readJson<{ project: string; file: string; tracker?: number }>(req);
    return sendJson(res, 200, await approveBreakdown(await projectById(body.project), body.file, body.tracker ?? 0));
  }
  // The templates a project offers: the built-ins, then its own files. One is found in that list by
  // id, never by a path built from the URL; a broken file is a choice with its error, not a 500.
  if (method === "GET" && path === "/api/workflows") return sendJson(res, 200, await templatesFor((await requireProject(url)).path));
  const workflowId = path.match(/^\/api\/workflows\/([^/]+)$/);
  if (method === "GET" && workflowId) {
    const project = await requireProject(url);
    const id = decodeURIComponent(workflowId[1]);
    // With a mission, the copy it pinned when it started: a project file edited or deleted since changes nothing it flies.
    const missionId = url.searchParams.get("mission");
    if (missionId) {
      // The id names a file, so it is held to the missions route's own pattern before it is read.
      const mission = /^[a-z0-9-]+$/.test(missionId) ? await readMission(project.id, missionId) : null;
      if (!mission) return sendJson(res, 404, { error: `no mission ${missionId}` });
      const w = workflowOf(mission);
      if (w.id !== id) return sendJson(res, 404, { error: `${mission.name} flies template ${w.id}, not ${id}` });
      // The record keeps the template, not where it came from, so a built-in's id reads as the built-in.
      const source = builtInWorkflows().some((b) => b.id === w.id) ? "built-in" : "project";
      return sendJson(res, 200, { ...choiceOf(w, source), mission: { id: mission.id, name: mission.name } });
    }
    const choice = (await templatesFor(project.path)).find((c) => c.id === id);
    if (!choice) return sendJson(res, 404, { error: `no template ${id}` });
    return sendJson(res, 200, choice);
  }
  if (path === "/api/missions") {
    const project = await requireProject(url);
    if (method === "GET") {
      await sweepMissions(project).catch((err: Error) => console.error(`mission sweep for ${project.name}:`, err.message));
      return sendJson(res, 200, (await listMissions(project.id)).map(({ chat: _chat, lead: _lead, ...m }) => m));
    }
    if (method === "POST") {
      const body = await readJson<{ name: string; brief: string; tracker?: number; template?: string }>(req);
      return sendJson(res, 200, await startMission(project, body.name, body.brief, body.tracker ?? 0, undefined, body.template));
    }
  }
  const missionAction = path.match(/^\/api\/missions\/([a-z0-9-]+)(?:\/(approve|interview|close|abandon|tidy|land|pause|resume|readings|report|say|stream|summarize))?$/);
  if (missionAction) {
    const project = await requireProject(url);
    const [, id, action] = missionAction;
    // Before the blessing the page reads the plan document; after it, only the run. Parsing
    // the plan on every poll of a mission that is already flying buys nothing.
    const page = async () => {
      const view = await missionView(project, id);
      return view.approved ? view : { ...view, planDoc: await previewPlan(project, id) };
    };
    if (method === "GET" && !action) {
      await sweepMissions(project).catch((err: Error) => console.error(`mission sweep for ${project.name}:`, err.message));
      return sendJson(res, 200, await page());
    }
    // The page's live feed: the view once on connect, then again whenever the record (or the
    // ledger it writes just after) changes. The record's mtime and the ledger's together say
    // whether anything moved; the view is only rebuilt when they did.
    if (method === "GET" && action === "stream") {
      const record = missionPath(project.id, id);
      const first = await page();
      const ledger = ledgerPath(project, first);
      const stamp = async () => (await Promise.all([record, ledger].map((f) => (f ? stat(f).then((s) => s.mtimeMs, () => 0) : 0)))).join(":");
      let seen = "";
      eventStream(req, res, {
        file: record,
        every: 1000,
        ping: 15_000,
        next: async () => {
          const now = await stamp();
          if (now === seen) return undefined;
          const view = seen ? await page() : first;
          seen = now;
          return view;
        },
      });
      return;
    }
    if (method === "POST" && action === "say") {
      const body = await readJson<{ text?: string; answers?: Record<string, { options?: string[]; other?: string }> }>(req);
      if (body.answers) return sendJson(res, 200, await answerLead(project, id, body.answers));
      if (!body.text?.trim()) return sendJson(res, 400, { error: "say something; an empty reply is not sent" });
      return sendJson(res, 200, await sayToStrikeLead(project, id, body.text));
    }
    if (method === "GET" && action === "report") {
      // Built before any header goes out, so a failure is a 500 with its reason, not an empty 200.
      const report = await missionReport(project, id);
      res.writeHead(200, { "content-type": "text/markdown; charset=utf-8" });
      return res.end(report);
    }
    if (method === "POST" && action === "readings") {
      const { byTask, state } = await readJson<{ byTask?: Record<string, string[]>; state?: "read" | "unread" }>(req);
      if (!byTask || !state) throw new Error("readings take byTask, each task's finding keys, and a state of read or unread");
      return sendJson(res, 200, await markReadings(project, id, byTask, state));
    }
    if (method === "POST" && action === "approve") return sendJson(res, 200, await approveMission(project, id));
    if (method === "POST" && action === "interview") return sendJson(res, 200, await openLeadTerminal(project, id));
    if (method === "POST" && action === "close") return sendJson(res, 200, await closeMission(project, id));
    // The brake.
    if (method === "POST" && action === "abandon") {
      return sendJson(res, 200, await abandonMission(project, id, async (claudeId) => {
        await stopAgent(claudeId);
        liveCache.clear();
      }));
    }
    if (method === "POST" && action === "pause") return sendJson(res, 200, await pauseMission(project, id, (await readJson<{ note?: string }>(req)).note ?? ""));
    if (method === "POST" && action === "resume") return sendJson(res, 200, await resumeMission(project, id));
    if (method === "POST" && action === "tidy") return sendJson(res, 200, { removed: await tidyWorktrees(project, id) });
    if (method === "POST" && action === "land") return sendJson(res, 200, await landAgain(project, id));
    if (method === "POST" && action === "summarize") return sendJson(res, 200, await summarizeMission(project, id));
  }
  const missionRelease = path.match(/^\/api\/missions\/([a-z0-9-]+)\/milestones\/(\d+)\/release$/);
  if (method === "POST" && missionRelease) {
    const project = await requireProject(url);
    return sendJson(res, 200, await releaseMilestone(project, missionRelease[1], Number(missionRelease[2]), (await readJson<{ note?: string }>(req)).note ?? ""));
  }
  const missionWalk = path.match(/^\/api\/missions\/([a-z0-9-]+)\/milestones\/(\d+)\/walkthrough$/);
  if (method === "POST" && missionWalk) {
    const project = await requireProject(url);
    return sendJson(res, 200, await recordWalkthrough(project, missionWalk[1], Number(missionWalk[2]), await readJson<WalkthroughPatch>(req)));
  }
  const missionTask = path.match(/^\/api\/missions\/([a-z0-9-]+)\/tasks\/([a-z0-9-]+)\/(retry|accept|readings)$/);
  if (method === "POST" && missionTask) {
    const project = await requireProject(url);
    const [, id, taskId, action] = missionTask;
    if (action === "retry") return sendJson(res, 200, await retryTask(project, id, taskId));
    if (action === "readings") {
      const { key, state } = await readJson<{ key?: string; state?: "read" | "later" }>(req);
      if (!key || !state) throw new Error("a reading needs a key and a state");
      return sendJson(res, 200, await markReading(project, id, taskId, key, state));
    }
    return sendJson(res, 200, await acceptTask(project, id, taskId, (await readJson<{ note?: string }>(req)).note ?? ""));
  }
  // The walkthrough document's own "send to Claude" button posts here (relative /feedback), exactly as the
  // skill's helper server accepted it: one JSON line appended beside the doc, in feedback/<vNNN>-feedback.jsonl.
  if (method === "POST" && path === "/feedback") {
    const referer = new URL(req.headers.referer ?? "", "http://localhost");
    const projectId = referer.searchParams.get("project");
    const docPath = referer.searchParams.get("path");
    if (!projectId || !docPath) throw new Error("feedback needs to come from a document served at /files?project=&path=");
    const project = await projectById(projectId);
    const doc = normalize(join(project.path, docPath));
    if (!doc.startsWith(`${project.path}/`)) throw new Error("document outside the project");
    const tag = `v${(docPath.match(/v(\d+(?:\.\d+)*)/)?.[1] ?? "").replace(/\./g, "")}`;
    const payload = await readJson<Record<string, unknown>>(req);
    const line = { ts: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"), caseId: payload.caseId ?? "", caseVersion: payload.caseVersion ?? 1, verdict: payload.verdict ?? "", note: payload.note ?? "" };
    const file = join(dirname(doc), "feedback", `${tag}-feedback.jsonl`);
    await mkdir(dirname(file), { recursive: true });
    await appendFile(file, `${JSON.stringify(line)}\n`, "utf8");
    return sendJson(res, 200, { ok: true, file: relative(project.path, file) });
  }
  // Review documents the ship produced, served read-only from inside the project.
  if (method === "GET" && path === "/files") {
    const project = await requireProject(url);
    const rel = url.searchParams.get("path") ?? "";
    const full = normalize(join(project.path, rel));
    if (!full.startsWith(`${project.path}/`) || !/\.(html|md|txt)$/.test(full)) {
      res.writeHead(403).end("only .html, .md and .txt inside the project");
      return;
    }
    const data = await readFile(full);
    res.writeHead(200, { "content-type": full.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain; charset=utf-8" });
    res.end(data);
    return;
  }
  if (method === "POST" && path === "/api/release-slots") {
    const body = await readJson<{ project: string; slot: SlotName; name?: string; deploy?: string }>(req);
    if (body.slot !== "next" && body.slot !== "next+1") throw new Error(`slot must be next or next+1, got "${String(body.slot)}"`);
    // Only the keys sent are touched: undefined leaves a value alone, "" clears it.
    const patch: ReleaseSlot = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.deploy !== undefined) patch.deploy = body.deploy;
    return sendJson(res, 200, await writeSlot((await projectById(body.project)).id, body.slot, patch));
  }
  if (method === "GET" && path === "/api/ship-schedule") {
    const schedule = await readSchedule((await requireProject(url)).id);
    const { from, to } = defaultWindow();
    return sendJson(res, 200, { schedule, occurrences: occurrences(schedule, from, to) });
  }
  if (method === "POST" && path === "/api/ship-schedule") {
    const body = await readJson<{ project: string; cadence: Cadence | null }>(req);
    return sendJson(res, 200, await setCadence((await projectById(body.project)).id, body.cadence ?? null));
  }
  if (method === "POST" && path === "/api/ship-schedule/day") {
    const body = await readJson<{ project: string; action: DayAction; date: string; to?: string; version?: string }>(req);
    return sendJson(res, 200, await markDay((await projectById(body.project)).id, body.action, body.date, { to: body.to, version: body.version }));
  }
  if (method === "POST" && path === "/api/edit") {
    try {
      return sendJson(res, 200, await editItem(await readJson<EditBody>(req)));
    } catch (err) {
      if (err instanceof StaleMoveError) return sendJson(res, 409, { error: err.message });
      throw err;
    }
  }
  // Type into a live interactive session over Claude Code's messaging socket.
  if (method === "POST" && /^\/api\/sessions\/\d+\/message$/.test(path)) {
    const pid = Number(path.split("/")[3]);
    const { text } = await readJson<{ text: string }>(req);
    if (!(await readRegistrySessions()).some((s) => s.pid === pid)) throw new Error(`pid ${pid} is not a running Claude session`);
    return sendJson(res, 200, await sendToSession(pid, text));
  }
  // Bring the terminal app a session lives in to the front (the tab itself is not scriptable).
  if (method === "POST" && /^\/api\/sessions\/\d+\/focus$/.test(path)) {
    const pid = Number(path.split("/")[3]);
    const app = (await readRegistrySessions()).some((s) => s.pid === pid) ? (await processHome(pid)).app : undefined;
    if (!app) throw new Error(`pid ${pid} is not a Claude session in a known terminal app`);
    await focusApp(app);
    return sendJson(res, 200, { ok: true, app });
  }
  // Formations: Cory's groupings of sessions, one lead and its flight.
  if (path === "/api/formations") {
    if (method === "GET") {
      const mine = await listFormations((await requireProject(url)).id);
      // A slot held for a starting session settles here, on the read that is already polling.
      // Nothing held means nothing to match, and this is polled every ten seconds: the walk
      // over every session's ancestry does not run unless a slot is actually waiting on it.
      if (!mine.some((f) => f.pending?.length)) return sendJson(res, 200, mine);
      const inTerminal = await terminalsBySession(await readRegistrySessions());
      const sessionByTerminal = new Map([...inTerminal].map(([sessionId, terminal]) => [terminal, sessionId]));
      const live = new Set(listTerminals().filter((t) => t.exitCode === null).map((t) => t.id));
      return sendJson(res, 200, await resolvePending(mine, sessionByTerminal, live));
    }
    if (method === "POST") {
      const body = await readJson<{ name?: string }>(req);
      return sendJson(res, 200, await createFormation((await requireProject(url)).id, body.name));
    }
  }
  const formationMatch = path.match(/^\/api\/formations\/([A-Za-z0-9-]+)$/);
  if (formationMatch) {
    const [, id] = formationMatch;
    if (method === "PATCH") return sendJson(res, 200, await updateFormation(id, await readJson(req)));
    if (method === "DELETE") { await deleteFormation(id); return sendJson(res, 200, { ok: true }); }
  }
  // Start a claude straight into a formation: it holds the slot until the session registers.
  const formationSessions = path.match(/^\/api\/formations\/([A-Za-z0-9-]+)\/sessions$/);
  if (formationSessions && method === "POST") {
    const body = await readJson<{ project: string; title: string; as: "lead" | "member"; cwd?: string }>(req);
    const terminal = await openTerminalFor({ project: body.project, kind: "new", title: body.title, cwd: body.cwd });
    const formation = await addPending(formationSessions[1], { terminal: terminal.id, as: body.as, title: body.title });
    return sendJson(res, 200, { terminal, formation });
  }

  // Rename a session: Maverick's own name for it, kept beside the CLI's read-only registry.
  if (method === "POST" && path === "/api/sessions/name") {
    const { sessionId, name } = await readJson<{ sessionId: string; name: string }>(req);
    if (!sessionId) throw new Error("rename needs a sessionId");
    return sendJson(res, 200, await setName(sessionId, name ?? ""));
  }
  // The workspace lists every session on the machine, so the guard is the registry, not the project.
  if (method === "POST" && /^\/api\/sessions\/\d+\/close$/.test(path)) {
    const pid = Number(path.split("/")[3]);
    if (!(await readRegistrySessions()).some((s) => s.pid === pid)) throw new Error(`pid ${pid} is not a Claude session`);
    process.kill(pid, "SIGTERM");
    liveCache.clear();
    return sendJson(res, 200, { ok: true });
  }

  if (method === "GET" && path === "/api/terminals") return sendJson(res, 200, listTerminals());
  if (method === "POST" && path === "/api/terminals") {
    try {
      return sendJson(res, 200, await openTerminalFor(await readJson<OpenTerminalBody>(req)));
    } catch (err) {
      if (err instanceof StaleMoveError) return sendJson(res, 409, { error: err.message });
      throw err;
    }
  }
  // A file dropped on a terminal or a composer: saved under the console's home, its path is what gets typed.
  if (method === "POST" && path === "/api/drop") {
    const name = (url.searchParams.get("name") ?? "file").replace(/[^\w.\-]+/g, "_").slice(0, 120) || "file";
    const dir = join(dirname(config.projectsFile), "drops");
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}-${name}`);
    await writeFile(file, await readBodyBytes(req));
    return sendJson(res, 200, { path: file });
  }
  if (termMatch) {
    const [, id, action] = termMatch;
    if (method === "GET" && action === "stream") return subscribe(id, res);
    if (method === "POST" && action === "input") {
      await writeInput(id, await readBodyBytes(req));
      return sendJson(res, 200, { ok: true });
    }
    if (method === "POST" && action === "resize") {
      const { cols, rows } = await readJson<{ cols: number; rows: number }>(req);
      resize(id, cols, rows);
      return sendJson(res, 200, { ok: true });
    }
    if (method === "DELETE" && !action) {
      closeTerminal(id);
      return sendJson(res, 200, { ok: true });
    }
  }
  const agentAction = path.match(/^\/api\/agents\/([0-9a-f]+)\/(stop|remove)$/);
  if (method === "POST" && agentAction) {
    // The CLI reports a refusal as a message on stdout with exit 0, so pass its words through and flag them.
    const [, id, action] = agentAction;
    const { stdout, stderr } = await run("claude", [action === "stop" ? "stop" : "rm", id]).catch((err: { stdout?: string; stderr?: string }) => ({ stdout: err.stdout ?? "", stderr: err.stderr ?? "" }));
    const output = `${stdout}${stderr}`.trim();
    const failed = /couldn't|could not|failed|error/i.test(output);
    if (!failed) liveCache.clear();
    return sendJson(res, 200, { ok: !failed, failed, output });
  }

  if (method === "GET") return serveStatic(path, res);
  res.writeHead(405).end();
};

// Supervised task sessions that finish get audited on their own; one pass a minute.
const sweepAll = async (): Promise<void> => {
  for (const project of await readProjects()) {
    try {
      const started = await sweep(project);
      for (const id of started) console.log(`auto-audit started for ${id} (${project.name})`);
      await sweepShips(project);
      await sweepMissions(project);
    } catch (err) {
      console.error(`sweep failed for ${project.name}:`, (err as Error).message);
    }
  }
};
setInterval(() => { sweepAll().catch((err: Error) => console.error("sweep:", err.message)); }, 60_000).unref();
// A Wingman or RIO that ends sweeps its project's missions then; the tick above is the backstop.
watchEndings(readProjects, sweepSoon);
// Run by the app's supervisor, stdin is a pipe from it: when that closes the supervisor is gone,
// however it went, and a server left on the port with nothing watching it is what M31 removes.
if (process.env.MAVERICK_SUPERVISED) process.stdin.on("end", () => process.exit(0)).resume();

createServer((req, res) => {
  handle(req, res).catch((err: Error) => {
    console.error(`${req.method} ${req.url} failed:`, err);
    if (!res.headersSent) sendJson(res, 500, { error: err.message });
    else res.end();
  });
}).listen(config.port, config.host, async () => {
  await loadKey();
  console.log(`maverick: http://localhost:${config.port}`);
  console.log(`  projects: ${config.projectsFile}`);
  const lan = lanAddress();
  if (config.host !== "127.0.0.1" && lan) console.log(`  lan: http://${lan}:${config.port}/?key=${accessKey}`);
  usage().catch((err: Error) => console.error("usage scan:", err.message));
  // The first read of every transcript is the slow one; it runs here so a peek seldom waits for it.
  refreshEntities().catch((err: Error) => console.error("entity index:", err.message));
});
