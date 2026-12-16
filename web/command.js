// The command center: every Claude session on the machine as a panel, grouped by project and
// by the session watching it (an audit parent and its task sessions sit in one bracket).
// A panel opens full screen as a conversation: prompts and replies rendered from the
// transcript, tool calls folded into chips, live. The dock terminal stays one click away for
// typing into a session. Nothing here knows about tokens; usage is the provider widget's job.

import { render as renderMd } from "./markdown.js";
import { enablePeek } from "./entity-peek.js";
import { jetSvg } from "./jet.js";
import { lamp } from "./lamp.js";
import { isEnded, missionWord } from "./mission/state.js";
import { icon } from "./icons.js";
import { questionLines } from "./inbox.js";
import { WANTS_YOU, lampOf, missionHref, missionLinks } from "./mission-links.js";
import { age } from "./time-words.js";
import { failed, leave, toast } from "./toast.js";
import { finished, owesReview, reviewBlocked, reviewOwed, reviewWantsYou, settled, stripState } from "./session-word.js";

const NEAR_BOTTOM = 80;
const rank = { waiting: 0, blocked: 0, busy: 1, running: 1, shell: 2, idle: 3, done: 4, exited: 5, stopped: 5, down: 5 };
const HOUR = 3600000;
const ARCHIVE_PAGE = 30;
const DAY = 24 * HOUR;
const OLD_MISSION = 7 * DAY;
/**
 * The agent's own word about itself, which outranks the registry's read of its process: it has
 * ended, or it is stopped at a prompt. Neither is something a live pid can show.
 */
const trustAgent = (s) => finished(s) || s === "blocked";
/** The prompt Maverick spawned an agent with: its words, not the person's, so it never reads as `you`. */
const SPAWN_PROMPT = /^You are (the|a|an|writing|summarizing)\b/;
/** The listing cuts a name at 60 characters, so a name that long, or stopped on punctuation, says it was cut. */
const listedName = (name) => (name && (name.length >= 59 || /[,:;]$/.test(name)) ? `${name.trimEnd()}…` : name);
/** A session named for a mission: the way the Wingman's record and listing name start. */
const belongsTo = (m, title) => Boolean(title) && (title.startsWith(`${m.name}: `) || title.startsWith(`${m.name} · `));

const clip = (s, n) => {
  const flat = (s ?? "").replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};
/** Markdown flattened to prose for a one-line excerpt: no fences, headings, emphasis, or link syntax. */
const plain = (md) =>
  (md ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/(^|\s)#{1,6}\s+/g, "$1")
    .replace(/\*\*([^*]+)(\*\*|$)/g, "$1")
    .replace(/[_*]([^_*\n]+)([_*]|$)/g, "$1")
    .replace(/[_*]+/g, "")
    .replace(/`([^`]*)(`|$)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "");
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

/** One flat list of sessions from the three sources the server returns. */
const assemble = (all) => {
  const byClaudeId = new Map(all.records.filter((r) => r.claudeId).map((r) => [r.claudeId, r]));
  // A name Cory typed outranks every derived title: Claude Code's first-prompt guess, the
  // record's loop, the agent's own name. One precedence, applied on every path below.
  const named = (sessionId, ...fallbacks) => all.names?.[sessionId] ?? fallbacks.find((f) => f) ?? null;
  const bySessionId = new Map();
  const sessions = [];
  for (const s of all.interactive) {
    sessions.push({
      key: `pid:${s.pid}`, kind: "interactive", pid: s.pid, sessionId: s.sessionId, cwd: s.cwd, project: s.project,
      title: named(s.sessionId, s.title, s.name, `pid ${s.pid}`), status: s.status ?? "idle", waitingFor: s.waitingFor, app: s.terminalId ? "Maverick" : s.app, tty: s.tty,
      elapsed: s.elapsed, at: s.updatedAt ?? s.startedAt, lastPrompt: s.lastPrompt, lastReply: s.lastReply, terminalId: s.terminalId,
    });
  }
  for (const s of sessions) bySessionId.set(s.sessionId, s);
  for (const a of all.background) {
    const record = byClaudeId.get(a.id);
    // A background agent's process is also in the registry; one panel, with the agent's id for attach and stop.
    const twin = bySessionId.get(a.sessionId);
    const merged = {
      ...(twin ?? {}),
      key: `bg:${a.id}`, kind: "background", claudeId: a.id, sessionId: a.sessionId, cwd: a.cwd, project: a.project ?? twin?.project ?? record?.project,
      title: named(a.sessionId, record?.loop, twin?.title, listedName(a.name), a.id), status: trustAgent(a.state) ? a.state : twin?.status ?? a.state ?? "running", at: twin?.at ?? a.startedAt, record,
      lastPrompt: a.lastPrompt ?? twin?.lastPrompt, lastReply: a.lastReply ?? twin?.lastReply,
    };
    if (twin) sessions.splice(sessions.indexOf(twin), 1, merged);
    else sessions.push(merged);
    bySessionId.set(a.sessionId, merged);
  }
  // A shell has no Claude behind it, so nothing above would ever mention it. It is still a
  // terminal you are working in, so it gets a strip like everything else, keyed by its pty.
  for (const t of all.shells ?? []) {
    sessions.push({
      key: `term:${t.id}`, kind: "shell", terminalId: t.id, sessionId: null, cwd: t.cwd, project: t.project,
      title: t.title, status: t.exitCode === null ? "shell" : "exited", app: "Maverick",
      at: Date.parse(t.startedAt), isShell: true,
    });
  }
  // Records that are parents of others (audit parents, drivers) or children of a parent.
  const parents = new Map();
  for (const r of all.records) {
    if (r.parent) {
      if (!parents.has(r.parent)) parents.set(r.parent, []);
      parents.get(r.parent).push(r);
    }
  }
  for (const r of all.records) if (r.role === "audit" && !parents.has(r.id)) parents.set(r.id, []);
  return { sessions, parents, records: all.records, byClaudeId };
};

export const mountCommandCenter = (root, ctx) => {
  const { el, text, api, post, ask, askClose, askEnd, loading, openTerminal, createTerminal, sendInput, acceptDrops } = ctx;
  // A PR, branch, worktree or item a session names is a chip that says where it stands.
  enablePeek();
  let all = null;
  let model = null;
  let timer = null;
  let editing = false; // a rename is open: the repaint would tear the input out mid-word
  let formations = [];
  let missions = [];
  let brainstorms = [];
  let activeFormation = new URLSearchParams(location.search).get("formation");
  // A strip is the paper flight strip a controller picks up and moves to another rack. The tabs
  // are the racks, so drag and drop is one rule: a strip dropped on a tab flies there. Inside a
  // formation the lead slot and the flight are two more racks, which is promote and demote.
  let dragging = null; // { sessionId, from: formation id or null for the rack, title }
  let archiveOpen = new URLSearchParams(location.search).has("archive"); // the Archive tab is showing; its rows are only drawn then
  let archiveQuery = "";
  let archiveShown = ARCHIVE_PAGE;
  let archived = { done: [], over: [], closed: [] }; // what has ended, read once per paint
  let archiveAgents = false; // the archive also lists what the missions spawned
  const asksOpen = new Set(); // the old missions whose asks are unfolded, kept across repaints

  /* ---------- panels ---------- */



  const roleChip = (record) => (record ? el("span", { class: "role" }, record.role) : null);

  const auditChip = (record) => {
    const v = record?.auditView;
    // A review still owed is said in the state column (`stripState`), so the row says it once.
    if (!v || v.verdict === "none" || v.verdict === "pending") return null;
    return el("span", { class: `verdict ${v.verdict}${v.decision ? ` ${v.decision}` : ""}` }, `${v.verdict}${v.decision ? ` · ${v.decision}` : ""}`);
  };

  /** Where the session lives. Inside a project's own section its name is on the heading already. */
  const whereText = (s, inProject = false, tty = true) => {
    const proj = all.projects.find((p) => p.id === s.project);
    const rel = proj ? s.cwd.replace(proj.path, "").replace(/^\//, "") : s.cwd.replace(/^\/Users\/[^/]+\//, "~/");
    const place = proj ? (inProject ? rel : `${proj.name}${rel ? `/${rel}` : ""}`) : rel;
    return [s.kind === "background" ? "background" : s.app ?? "terminal", tty ? s.tty : null, place].filter(Boolean).join(" · ");
  };

  /**
   * Every agent the missions' records name by id, with its mission and whole name: each task's
   * Wingman and RIO, each milestone's walkthrough and conflict resolve, and the summary. Built once
   * per paint (`paint` clears it), since every strip asks.
   */
  let agentIndex = null;
  const agentsByMission = () => {
    if (agentIndex) return agentIndex;
    agentIndex = new Map();
    const put = (id, mission, name) => { if (id) agentIndex.set(id, { mission, name }); };
    for (const m of missions) {
      for (const x of m.milestones) {
        for (const t of x.tasks) {
          put(t.claudeId, m, `Wingman · ${t.title}`);
          put(t.review?.claudeId, m, `RIO · ${t.title}`);
        }
        put(x.walkthrough?.claudeId, m, `walkthrough · ${x.title}`);
        put(x.resolve?.claudeId, m, `resolve · ${x.title}`);
      }
      put(m.summary?.claudeId, m, `summary · ${m.name}`);
    }
    return agentIndex;
  };
  /** The mission a spawned session flies for, if any. */
  const missionOf = (s) => {
    const known = s.claudeId && agentsByMission().get(s.claudeId)?.mission;
    if (known) return known;
    const recorded = (s.record ?? model.byClaudeId.get(s.claudeId))?.mission;
    // A RIO has no record, and a retried task keeps only its newest agent's id, so an older one is known by its name.
    const task = (s.title ?? "").replace(/^(RIO|Wingman) · /, "").replace(/…$/, "");
    return missions.find((m) => m.id === recorded || belongsTo(m, s.title) || s.cwd?.includes(`/worktrees/${m.id}-`) || s.title === `summary · ${m.name}`
      || (task.length > 8 && task !== s.title && m.milestones.some((x) => x.tasks.some((t) => t.title.startsWith(task)))));
  };
  /** When a mission is dated: the day it flew, or the day it was opened. */
  const missionAt = (m) => Date.parse(m.approved ?? m.created);
  /** A mission's own session, drawn under the mission's row: its name steps in, and every column keeps its x. */
  const crewStrip = (node) => {
    node.classList.add("crew");
    return node;
  };
  /** A labelled line under a strip: the exchange, an ask's reason. */
  const sayLine = (who, body, cls = "claude") => el("p", { class: cls }, el("span", { class: "who" }, who), body);

  const dockFor = (s) => (s.kind === "background" ? { kind: "attach", id: s.claudeId, title: s.title } : { kind: "resume", sessionId: s.sessionId, title: s.title });

  /** `long` names the object: the rack has one column to spare, the overlay header has room. */
  /** A strip's name is its button: Enter and a screen reader reach it as the control that opens the strip; a click anywhere else on the strip still opens it for a pointer. */
  const stripName = (text, open) => el("button", { type: "button", class: "strip-name", onclick: (e) => { e.stopPropagation(); open(); } }, text);
  /** A page strip's one verb, in the verbs' own column for open, so every open on the page shares one x. */
  const openAct = (title, open) => [el("span", {}), el("button", { type: "button", class: "ghost act primary-act", title, onclick: open }, "open")];
  /** What an empty place says, and the one thing to do about it. */
  const emptyStart = (message, button) => el("div", { class: "cc-empty-start" }, message ? el("p", { class: "muted small" }, message) : null, button);
  const clipboardDenied = () => toast("The browser would not give up the clipboard: allow clipboard access for this page.", { error: true });
  /** A session between turns whose last reply ends on a question is asking you; one that does not has replied. */
  const asksYou = (s) => /\?\s*$/.test(plain(s.lastReply));

  const endButton = (s, cls = "danger", long = false) =>
    // An ended session whose review is still owed has nothing to end, and removing its record would drop the review.
    owesReview(s, s.record)
      ? el("span", {})
    : s.isShell
      ? el("button", { type: "button", class: cls, title: `close the shell "${s.title}"`, onclick: async (e) => {
          e.stopPropagation();
          if (!(await askEnd(false, `the shell "${s.title}"`))) return;
          try {
            await api(`/api/terminals/${s.terminalId}`, { method: "DELETE" });
            toast(`closed ${s.title}`);
          } catch (err) {
            failed(`close ${s.title}`, err);
          }
          window.setTimeout(load, 600);
        } }, long ? "close shell" : "end")
    : s.kind === "background"
      ? el("button", { type: "button", class: cls, onclick: async (e) => {
          e.stopPropagation();
          const done = finished(s.status);
          if (!(await askEnd(done, `"${s.title}"`))) return;
          try {
            const r = await post(`/api/agents/${s.claudeId}/${done ? "remove" : "stop"}`);
            toast(r.output || (done ? `removed ${s.title}` : `stopped ${s.title}`), { error: Boolean(r.failed) });
          } catch (err) {
            failed(`${done ? "remove" : "stop"} ${s.title}`, err);
          }
          window.setTimeout(load, 1200);
        }, title: finished(s.status) ? `remove the record for "${s.title}"` : `end the background agent running "${s.title}"` },
        finished(s.status) ? (long ? "remove record" : "remove") : long ? "end session" : "end")
      : el("button", { type: "button", class: cls, onclick: async (e) => {
          e.stopPropagation();
          if (!(await askClose(s))) return;
          try {
            await post(`/api/sessions/${s.pid}/close`);
            toast(`closed ${s.title}`);
          } catch (err) {
            failed(`close ${s.title}`, err);
          }
          window.setTimeout(load, 1500);
        }, title: `end the Claude running "${s.title}"` }, long ? "end session" : "end");

  /** Open the session full screen with its terminal already attached. */
  const terminalButton = (s) => el("button", { type: "button", class: "ghost act primary-act", title: "open this session with its terminal", onclick: (e) => { e.stopPropagation(); openFull(s, { stick: true }); } }, "open");

  /**
   * Rename in place, the way a controller annotates a flight strip: the name becomes an input
   * where it sits. Enter or blur commits, Escape restores, an empty name hands the session back
   * the title Claude Code derived from its first prompt.
   */
  const renameButton = (s, nameEl) =>
    el("button", { type: "button", class: "ghost act", title: `rename "${s.title}"`, onclick: () => {
      const input = el("input", { type: "text", class: "strip-rename", value: s.title, "aria-label": `rename ${s.title}` });
      // A draggable ancestor swallows text selection inside the input, so the strip puts its
      // handle down while the name is being typed.
      const host = nameEl.closest(".strip");
      host?.setAttribute("draggable", "false");
      const restore = () => { editing = false; host?.setAttribute("draggable", "true"); input.replaceWith(nameEl); };
      const commit = async () => {
        if (!input.isConnected) return; // already restored, by Escape or by the blur that follows it
        const name = input.value.trim();
        const was = s.title;
        restore();
        if (name === was) return;
        // Show the new name at once: rebuilding every session record takes over a second, and a
        // rename that appears to do nothing reads as a rename that failed.
        s.title = name || was;
        nameEl.textContent = s.title;
        try {
          await post("/api/sessions/name", { sessionId: s.sessionId, name });
          toast(name ? `renamed to "${name}"` : "name cleared");
        } catch (err) {
          s.title = was;
          nameEl.textContent = was;
          failed(`rename "${was}"`, err);
        }
      };
      input.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") { ev.preventDefault(); commit(); }
        else if (ev.key === "Escape") { ev.preventDefault(); restore(); }
      });
      input.addEventListener("blur", commit);
      editing = true;
      nameEl.replaceWith(input);
      input.focus();
      input.select();
    } }, "rename");

  /** A session with no id cannot be renamed; the slot still shows the verb, greyed. */
  const disabledRename = () => {
    const b = el("button", { type: "button", class: "ghost act", title: "this session has no id to rename" }, "rename");
    b.disabled = true;
    return b;
  };

  /** The last exchange, carried only by the strips you are meant to read. */
  const say = (s) =>
    el("div", { class: "strip-say" },
      s.lastPrompt && !SPAWN_PROMPT.test(s.lastPrompt) ? sayLine("you", text(clip(plain(s.lastPrompt), 150)), "you") : null,
      s.lastReply ? sayLine("claude", text(clip(plain(s.lastReply), 260))) : el("p", { class: "claude empty" }, "nothing said yet"));

  /**
   * One session as a flight progress strip. The line is a grid of fixed columns, so the lamp,
   * state, timing and the three verbs line up down the whole rack however long a title runs.
   * `full` carries the last exchange under the line; `line` is the bare strip.
   */
  /**
   * The six columns every strip shares, in order. A live session and a dead record both go
   * through here, so the two can never drift out of alignment with each other. An action slot
   * is always emitted: a missing verb would slide the rest into the wrong column.
   */
  const stripLine = ({ status, band, name, lead = null, chips = [], state, note, when, up, where, acts = [] }) =>
    el("div", { class: "strip-line" },
      lamp(status, band),
      el("div", { class: "strip-id" }, lead, name, ...chips),
      el("span", { class: "strip-state", title: [state, note].filter(Boolean).join(" · ") }, el("b", {}, state), note ? el("i", {}, note) : null),
      el("span", { class: "strip-when", title: [when, up].filter(Boolean).join(" · ") }, when),
      el("span", { class: "strip-where", title: where }, where),
      el("div", { class: "strip-acts" }, ...acts));

  /** The RIO an ended session's review is stopped in, when it is listed: what that session's open reaches. */
  const reviewerAt = (s, record) =>
    finished(s.status) && reviewBlocked(record) ? sessionByClaudeId(record.audit?.claudeId) : null;

  /** One session as a flight progress strip. `wide` carries the last exchange under the line. */
  const strip = (s, record, wide = false, band = "") => {
    // The name is the strip's control: Enter and a screen reader reach it as a button, and a
    // click anywhere else on the strip still opens it for a pointer.
    const inFormation = formations.find((x) => x.id === activeFormation) ?? null;
    // The where column names the mission, and a bare task is the Wingman that built it, as the RIO's row beside it says.
    const mission = missionOf(s);
    const shown = mission && belongsTo(mission, s.title) ? `Wingman · ${s.title.slice(mission.name.length).replace(/^(: | · )/, "")}` : s.title;
    const name = stripName(shown, () => openIt());
    const said = stripState(s, record);
    // A review stopped at a prompt is the RIO's to answer, so the strip opens the RIO and wears its lamp.
    const target = reviewerAt(s, record) ?? s;
    const status = target.status;
    // Inside a formation a strip opens where it sits, so several run at once. In the rack it
    // still goes full screen: sixteen strips have no room to hold a conversation open.
    const expandable = target === s && (s.isShell || (Boolean(inFormation) && Boolean(s.sessionId)));
    const isOpen = expandable && opened.has(s.key);
    const openIt = () => (expandable ? toggleOpen(s.key) : openFull(target));
    const node = el("article", {
      class: `strip ${status}${s.isShell ? " is-shell" : ""}${settled(s, record) ? " finished" : ""}${wide ? " full" : ""}${isOpen ? " open" : ""}`,
      "data-key": s.key,
      title: s.title,
      // A session with no id has nothing a formation could hold on to, so it stays put.
      draggable: s.sessionId ? "true" : "false",
      ondragstart: (e) => {
        dragging = { sessionId: s.sessionId, from: activeFormation, title: s.title };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", s.sessionId);
        document.body.classList.add("dragging-strip");
      },
      ondragend: endDrag,
      // Inside a formation the same moves the drags make are on the strip, for a pointer that
      // would rather click and for the keyboard's own menu key.
      oncontextmenu: s.sessionId ? (e) => { e.preventDefault(); if (inFormation) stripMenu(inFormation, s, e.clientX, e.clientY); else rackMenu(s, e.clientX, e.clientY); } : null,
      onclick: (e) => { if (!e.target.closest("button, input, .cc-pane")) openIt(); },
    },
    stripLine({
      status,
      band,
      name,
      lead: expandable
        ? el("button", { type: "button", class: "strip-turn", "aria-label": isOpen ? `collapse ${s.title}` : `open ${s.title} here`, "aria-expanded": String(isOpen), title: isOpen ? "collapse back to the strip" : "open this session here, beside the others", onclick: (e) => { e.stopPropagation(); openIt(); } }, icon("chevron"))
        // In a formation a strip that cannot open in place keeps the chevron's column, so its name lines up with the rest.
        : inFormation ? el("span", { class: "strip-turn", "aria-hidden": "true" })
        : null,
      chips: [roleChip(record), auditChip(record)],
      // An idle session in Needs you asked you something; in Ready to review it replied. Say which, not just "idle".
      state: band === "action" ? (asksYou(s) ? "asked you" : "replied") : said.state,
      note: said.note,
      when: age(s.at),
      up: s.elapsed ? `up ${s.elapsed}` : null,
      where: mission?.name ?? whereText(s, true, false),
      acts: [s.sessionId ? renameButton(s, name) : disabledRename(), terminalButton(target), endButton(s, "ghost act end")],
    }),
    // An open strip shows the conversation itself; the one-line excerpt would only repeat it. A
    // blocked review's line is what its RIO asked.
    isOpen ? null : wide ? say(target) : null);
    if (isOpen) node.append(paneFor(s).node);
    return node;
  };

  /** The pane a strip holds open, made once and kept while the strip stays open. */
  const paneFor = (session) => {
    const open = panes.get(session.key);
    if (open?.inline) {
      open.session = session;
      return open;
    }
    return makePane(session, { inline: true });
  };

  /** A record whose session is gone: the strip stays in the rack, greyed, carrying its handoff. */
  const ghost = (record) =>
    el("article", { class: `strip ghost ${record.status}`, title: record.loop },
      stripLine({
        status: "stopped",
        band: "stale",
        name: el("h3", { class: "strip-name" }, record.loop),
        chips: [roleChip(record), auditChip(record)],
        state: reviewOwed(record) ?? record.status,
        when: record.ended ? age(Date.parse(record.ended)) : "",
        where: record.pr ?? "",
      }),
      record.handoff ? el("div", { class: "strip-say" }, el("p", { class: "claude" }, el("span", { class: "who" }, "handoff"), text(clip(record.handoff, 240)))) : null);

  const sessionByClaudeId = (id) => (id ? model.sessions.find((s) => s.claudeId === id) ?? null : null);
  const sessionForRecord = (r) => (r.claudeId ? sessionByClaudeId(r.claudeId) : model.sessions.find((s) => s.sessionId === r.id) ?? null);

  /** A lead and the sessions it watches: the lead's own strip, then its wings indented under it. */
  const formation = (parentRecord, used) => {
    const children = model.parents.get(parentRecord.id) ?? [];
    const parentSession = sessionForRecord(parentRecord);
    if (parentSession) used.add(parentSession.key);
    const lead = el("div", { class: "cc-lead" },
      jetSvg("jet-glyph lead"),
      el("span", { class: "role" }, parentRecord.role === "audit" ? "audit parent" : parentRecord.role),
      el("b", {}, parentRecord.loop),
      el("span", { class: "sub" }, `${parentSession ? parentSession.status : parentRecord.status} · watching ${children.length} session${children.length === 1 ? "" : "s"}`),
      parentSession ? el("button", { type: "button", class: "ghost", onclick: () => openFull(parentSession) }, "open lead") : null,
    );
    const wings = el("div", { class: "rack-strips cc-wings" });
    for (const c of children) {
      const s = sessionForRecord(c);
      if (s) {
        used.add(s.key);
        wings.append(strip(s, c, true, "working"));
      } else wings.append(ghost(c));
    }
    if (!children.length) wings.append(el("p", { class: "muted small cc-empty" }, "no task sessions under this lead yet: pick it when you spawn from a card"));
    return el("section", { class: "cc-formation" }, lead, wings);
  };

  /* ---------- formations: a lead and its flight, as tabs ---------- */

  /** PATCH without repainting: a move across two formations is two writes and one paint. */
  const patchFormation = async (id, patch) => {
    const next = await api(`/api/formations/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
    formations = formations.map((f) => (f.id === id ? next : f));
    return next;
  };

  const saveFormation = async (id, patch) => {
    await patchFormation(id, patch);
    paint();
  };

  const endDrag = () => {
    dragging = null;
    document.body.classList.remove("dragging-strip");
    for (const n of document.querySelectorAll(".drop-on")) n.classList.remove("drop-on");
  };

  /** Wire a node as somewhere a strip in the air can land. `accepts` decides; `land` moves it. */
  const dropZone = (node, accepts, land) => {
    node.addEventListener("dragover", (e) => {
      if (!dragging || !accepts(dragging)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      node.classList.add("drop-on");
    });
    // Crossing into a child fires dragleave on the parent, and the ring would flicker off.
    node.addEventListener("dragleave", (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove("drop-on"); });
    node.addEventListener("drop", (e) => {
      node.classList.remove("drop-on");
      if (!dragging || !accepts(dragging)) return;
      e.preventDefault();
      const d = dragging;
      endDrag();
      land(d);
    });
    return node;
  };

  const leaveFormation = (f, sessionId) =>
    patchFormation(f.id, f.lead === sessionId ? { lead: null } : { members: f.members.filter((m) => m !== sessionId) });

  /**
   * A strip dropped on a tab flies to that rack: it leaves whichever formation it was in and
   * joins the one it landed on. Dropping on "Rack" is the same move with nothing to join, which
   * is how a session is taken out of a formation.
   */
  const moveTo = async (d, toId) => {
    try {
      const from = d.from ? formations.find((f) => f.id === d.from) : null;
      if (from) await leaveFormation(from, d.sessionId);
      const to = toId ? formations.find((f) => f.id === toId) : null;
      if (to) await patchFormation(to.id, { members: [...to.members, d.sessionId] });
      toast(to ? `${d.title} joined ${to.name}` : `${d.title} left ${from?.name ?? "the formation"}`);
    } catch (err) {
      failed(`move ${d.title}`, err);
    }
    paint();
  };

  /** Promote to lead. Whoever was leading drops into the flight, so the roster is unchanged. */
  const promote = async (f, sessionId) => {
    try {
      await patchFormation(f.id, { lead: sessionId, members: [...f.members.filter((m) => m !== sessionId), ...(f.lead && f.lead !== sessionId ? [f.lead] : [])] });
      toast(`${f.name} has a new lead`);
    } catch (err) {
      failed("change the lead", err);
    }
    paint();
  };

  const demote = async (f, sessionId) => {
    try {
      await patchFormation(f.id, { lead: null, members: [...f.members, sessionId] });
      toast(`${f.name} is flying without a lead`);
    } catch (err) {
      failed("stand the lead down", err);
    }
    paint();
  };

  /** This project's sessions, minus whoever is already in this formation. */
  const mySessions = () => model.sessions.filter((s) => s.project === ctx.projectId);
  const addable = (f) => mySessions().filter((s) => s.sessionId && s.sessionId !== f.lead && !f.members.includes(s.sessionId));

  const disband = async (f) => {
    if (!(await askEnd(true, `formation ${f.name}`))) return;
    await api(`/api/formations/${f.id}`, { method: "DELETE" });
    formations = formations.filter((x) => x.id !== f.id);
    if (activeFormation === f.id) activeFormation = null;
    paint();
  };

  const renameFormation = async (f) => {
    const name = await ask({ title: `Rename ${f.name}`, body: "Callsigns are easier to hold than numbers, but it is your formation.", confirm: "rename", field: { value: f.name, placeholder: "callsign" } });
    if (name && name !== f.name) saveFormation(f.id, { name });
  };

  /** A little menu at the pointer: `[label, run, class]` a row. */
  /**
   * Every menu on the page opens through here. A click anywhere else closes it, so it is modal: a
   * scrim takes that click and nothing under it is reachable while it is open. It is placed at the
   * pointer and held inside the window, the keyboard lands on its first row, and Escape leaves it
   * where the focus came from. `build(close)` makes the menu, with `close` for its rows to call.
   */
  const openMenu = (x, y, build) => {
    document.querySelector(".menu-scrim")?.remove();
    document.querySelector(".tab-menu, .pick-menu")?.remove();
    const back = document.activeElement;
    const close = () => { scrim.remove(); menu.remove(); };
    const scrim = el("div", { class: "menu-scrim", onclick: close });
    const menu = build(close);
    document.body.append(scrim, menu);
    const { width, height } = menu.getBoundingClientRect();
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - height - 8))}px`;
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
    menu.querySelector("button")?.focus();
    menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); back?.focus?.(); } });
  };
  const popMenu = (label, x, y, rows) => openMenu(x, y + 4, (close) =>
    el("div", { class: "menu tab-menu", role: "dialog", "aria-modal": "true", "aria-label": label },
      ...rows.map(([caption, run, cls]) =>
        el("button", { type: "button", class: `pick-row${cls ? ` ${cls}` : ""}`, onclick: () => { close(); run(); } }, el("b", {}, caption)))));


  /**
   * A formation in a window of its own, with the page's navigation left behind. Sized to a
   * working pane rather than a browser default, because the point of it is room.
   */
  const popOut = (f) => {
    const u = new URL(location.href);
    u.searchParams.set("view", "workspace");
    u.searchParams.set("formation", f.id);
    u.searchParams.set("bare", "1");
    const win = window.open(u.toString(), `maverick-${f.id}`, "width=1280,height=900");
    if (win) win.focus();
    else toast("The browser blocked the pop-out: allow pop-ups for this address, then try again.", { error: true });
  };

  /** Right-click a formation tab. Closing a tab should not need a trip into the formation. */
  const tabMenu = (f, x, y) =>
    popMenu(`${f.name} formation`, x, y, [
      ["Open in its own window", () => popOut(f)],
      ["Rename…", () => renameFormation(f)],
      ["Disband", () => disband(f), "danger"],
    ]);

  /** Right-click a strip inside a formation: the drags, for anyone who would rather click. */
  /** A rack strip's right-click menu: the click path for the drag onto a formation tab. */
  const rackMenu = (s, x, y) =>
    popMenu(s.title, x, y, formations.length
      ? formations.map((f) => [`Join ${f.name}`, () => moveTo({ sessionId: s.sessionId, from: null, title: s.title }, f.id)])
      : [["No formation yet: make one with + beside the tabs", () => {}]]);

  const stripMenu = (f, s, x, y) =>
    popMenu(`${s.title} in ${f.name}`, x, y, [
      f.lead === s.sessionId
        ? ["Drop into the flight", () => demote(f, s.sessionId)]
        : ["Promote to lead", () => promote(f, s.sessionId)],
      [`Remove from ${f.name}`, () => moveTo({ sessionId: s.sessionId, from: f.id, title: s.title }, null), "danger"],
    ]);

  const formationTabs = () => {
    const tab = (id, label, count, f, on = !archiveOpen && activeFormation === id) =>
      // The tab on show says so to a screen reader too; pressing it again has nowhere else to go.
      dropZone(el("button", { type: "button", class: on ? "on" : "", ...(on ? { "aria-current": "true" } : {}),
        title: f ? `${f.name} · drop a strip here to bring it into the flight · right-click to pop out, rename or disband` : "every session in this project · drop a strip here to take it out of its formation",
        oncontextmenu: f ? (e) => { e.preventDefault(); tabMenu(f, e.clientX, e.clientY); } : null,
        onclick: () => showFormation(id) }, label, count != null ? el("b", {}, String(count)) : null),
      // The rack you came from is not somewhere to land.
      (d) => d.from !== id, (d) => moveTo(d, id));
    return el("div", { class: "forms" },
      // With the list unreadable there is no count to give, so none is shown rather than a zero.
      tab(null, "Rack", sessionsFailed ? null : mySessions().filter((s) => !settled(s, s.record)).length + missions.filter((m) => !isEnded(m.status)).length),
      ...formations.filter(onTabRow).map((f) => tab(f.id, crewMissionOf(f) ? `${f.name} crew` : f.name, liveSlots(f), f)),
      sessionsFailed ? null : el("button", { type: "button", class: `archive-tab${archiveOpen || (activeFormation && formations.some((f) => f.id === activeFormation && !onTabRow(f))) ? " on" : ""}`, ...(archiveOpen ? { "aria-current": "true" } : {}), title: "everything that has ended in this project", onclick: () => { setArchive(true); activeFormation = null; paint(); } }, "Archive", el("b", {}, String(archived.done.length + archived.over.length + archived.closed.length))),
      el("button", { type: "button", class: "new shell", title: "open a shell in this project", onclick: async () => {
        try {
          const t = await post("/api/terminals", { project: ctx.projectId, kind: "shell", cols: 120, rows: 34 });
          activeFormation = null;
          const u = new URL(location.href);
          u.searchParams.delete("formation");
          history.replaceState({}, "", u);
          opened.add(`term:${t.id}`);
          writeOpen();
          toast(`${t.title} opened`);
          await load();
        } catch (err) {
          failed("open a shell", err);
        }
      } }, icon("terminal"), "shell"),
      el("button", { type: "button", class: "new", title: "new formation", "aria-label": "new formation", onclick: async () => {
        try {
          const f = await api("/api/formations?project=" + encodeURIComponent(ctx.projectId), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
          formations = [...formations, f];
          activeFormation = f.id;
          toast(`${f.name} formed`);
          paint();
        } catch (err) {
          failed("make a formation", err);
        }
      } }, icon("plus")));
  };

  const pickSession = (f, onPick, label) => {
    const options = addable(f);
    if (!options.length) return toast("every session in this project is already in this formation");
    openMenu(24, 96, (close) => el("div", { class: "menu pick-menu", role: "dialog", "aria-modal": "true", "aria-label": label },
      el("h4", {}, label),
      ...options.map((s) => el("button", { type: "button", class: "pick-row", onclick: () => { close(); onPick(s); } },
        lamp(s.status), el("b", {}, s.title), el("i", {}, s.status)))));
  };

  const setArchive = (open) => {
    archiveOpen = open;
    const u = new URL(location.href);
    if (open) { u.searchParams.set("archive", "1"); u.searchParams.delete("formation"); } else u.searchParams.delete("archive");
    history.replaceState({}, "", u);
  };
  /** A formation's sessions still running: one with none is finished, and lives in the archive. */
  const liveSlots = (f) => {
    const live = new Set(mySessions().filter((s) => s.sessionId && !settled(s, s.record)).map((s) => s.sessionId));
    return [f.lead, ...f.members].filter((id) => live.has(id)).length + (f.pending?.length ?? 0);
  };
  /** A formation keeps its tab while anything in it runs, and a crew's while its mission is open: between waves of Wingmen it is still the way to the mission (Cory, 2026-11-12). */
  const onTabRow = (f) => liveSlots(f) > 0 || Boolean(crewMissionOf(f));
  /** Leave the archive for a formation's tab, or for the rack with none. */
  const showFormation = (id) => {
    setArchive(false);
    activeFormation = id;
    const u = new URL(location.href);
    if (id) u.searchParams.set("formation", id); else u.searchParams.delete("formation");
    history.replaceState({}, "", u);
    paint();
  };
  /** Everything the formation is holding: its lead, its flight, and the slots still starting. */
  const slots = (f) => (f.lead ? 1 : 0) + f.members.length + (f.pending?.length ?? 0);

  /** A slot held for a session that is still starting: the strip is drawn, waiting for its session. */
  const startingSlot = (p) =>
    el("article", { class: "strip ghost starting", title: `${p.title} is starting in a terminal of its own; it takes this slot as Claude Code registers it` },
      stripLine({
        status: "busy",
        band: "working",
        name: el("h3", { class: "strip-name" }, p.title),
        state: "starting",
        when: "",
        where: "waiting for it to register",
      }));

  /**
   * Start a claude straight into this formation, so the flight grows in one step instead of
   * two. The slot is held by the pty it starts in and fills itself the moment Claude Code
   * registers the session, which is also what wires the strip's `open` to this same terminal.
   * It inherits the lead's working directory when that is inside the project, so a flight works
   * one tree. The callsign (the lead is 1) names the slot while it is starting and titles its
   * terminal; the session itself keeps whatever title Claude Code derives, which says more about
   * the work than a position does.
   */
  const newSessionButton = (f, as) => {
    const title = `${f.name} ${as === "lead" ? 1 : slots(f) + 1}`;
    return el("button", { type: "button", class: "ghost", title: `start a new claude in this formation as ${title}`, onclick: async (e) => {
      e.stopPropagation();
      const leader = f.lead ? mySessions().find((s) => s.sessionId === f.lead) : null;
      const path = all.projects.find((p) => p.id === ctx.projectId)?.path;
      const inside = leader?.cwd && path && (leader.cwd === path || leader.cwd.startsWith(`${path}/`));
      try {
        const { formation } = await post(`/api/formations/${f.id}/sessions`, { project: ctx.projectId, title, as, ...(inside ? { cwd: leader.cwd } : {}) });
        formations = formations.map((x) => (x.id === formation.id ? formation : x));
        toast(`${title} is starting; it takes its slot as it registers`);
        paint();
      } catch (err) {
        failed(`start ${title}`, err);
      }
    } }, "new session");
  };

  /**
   * A mission's formation seats its Strike Lead as the lead. The Strike Lead talks in the mission's
   * chat a turn at a time, so between turns no process runs and the registry lists no session for
   * the seat; it is still taken. Nothing opens from it here: its conversation is the mission's chat.
   */
  const strikeLeadStrip = (m) => {
    const over = isEnded(m.status);
    const [status, state, note] = over ? ["done", "ended", null] : m.leadBusy ? ["busy", "working", "writing in the mission's chat"] : ["idle", "idle", "between turns"];
    return el("article", { class: `strip seat ${status}${over ? " finished" : " full"}`, "data-key": `lead:${m.id}`, title: `the Strike Lead of ${m.name}` },
      stripLine({
        status,
        band: over ? "done" : "working",
        name: el("h3", { class: "strip-name" }, "Strike Lead"),
        state,
        note,
        when: "",
        where: "the mission's chat",
      }));
  };

  const formationView = (f) => {
    const byId = new Map(mySessions().filter((s) => s.sessionId).map((s) => [s.sessionId, s]));
    const lead = f.lead ? byId.get(f.lead) : null;
    const mission = missions.find((m) => m.formation === f.id);
    // The seat is the Strike Lead's while it is not a listed session: a lead the person put there is one.
    const strikeLead = f.lead && !lead && mission ? strikeLeadStrip(mission) : null;
    const flight = f.members.map((id) => byId.get(id)).filter(Boolean);
    const gone = (f.lead && !lead && !mission ? 1 : 0) + f.members.length - flight.length;
    const holding = f.pending ?? [];
    const starting = (as) => holding.filter((p) => p.as === as);
    // Once the lead is open it takes a column of its own and the flight becomes the rail beside
    // it: that is the whole point of a formation, typing to the one that orchestrates while the
    // rest stay in sight. Closed, the lead is a single line and a column would be empty space.
    // A window opened onto one formation has come here to work, not to browse a list. With the
    // page's chrome gone there is also nothing left to tell you a strip expands, so landing on
    // two collapsed lines means landing with nowhere to type. Open the lead, or the first of the
    // flight if there is no lead.
    if (bare && !opened.size) {
      const first = lead ?? flight[0];
      if (first) {
        opened.add(first.key);
        writeOpen();
      }
    }
    // Nothing left running: a record of who flew, with nothing offering to start more of it. Keyed on
    // what runs, not on the tab row: a crew between waves keeps its tab and shows this record.
    if (!liveSlots(f)) {
      const crew = [...(lead ? [lead] : []), ...flight];
      return el("section", { class: "cc-project" },
        el("div", {}, el("h2", { class: "archive-formation-name" }, f.name), el("p", { class: "muted small" }, crewMissionOf(f) ? "Every session in this formation has ended; its Strike Lead is still on the mission." : "Everything in this formation has ended.")),
        el("section", { class: "rack archive", "aria-label": f.name },
          rackHead(el("span", { class: "rack-col name" }, "Session")),
          el("div", { class: "rack-strips" }, strikeLead, ...crew.map((s) => strip(s, model.byClaudeId.get(s.claudeId), false, "done")))));
    }
    const leadOpen = Boolean(lead && opened.has(lead.key));
    return el("section", { class: `cc-project formation${leadOpen ? " with-lead" : ""}` },
      // Drop a strip on the lead slot to put it in front; the lead it replaces joins the flight.
      dropZone(el("section", { class: "rack lead-rack" },
        el("h2", {}, jetSvg("jet-glyph band"), el("span", {}, "Oversight"),
          el("span", { class: "spacer" }),
          el("button", { type: "button", class: "ghost", onclick: (e) => { e.stopPropagation(); pickSession(f, (s) => saveFormation(f.id, { lead: s.sessionId }), "Who is the lead?"); } }, lead || strikeLead ? "change lead" : "assign a lead"),
          lead || strikeLead || starting("lead").length ? null : newSessionButton(f, "lead")),
        lead
          ? el("div", { class: "rack-strips" }, strip(lead, model.byClaudeId.get(lead.claudeId), true, "working"))
          : strikeLead
            ? el("div", { class: "rack-strips" }, strikeLead)
            : starting("lead").length
              ? el("div", { class: "rack-strips" }, ...starting("lead").map(startingSlot))
              : el("p", { class: "muted small cc-empty" }, "No lead yet. The lead is the session that orchestrates; the flight reports into it. Drop a strip here to put one in front.")),
        (d) => d.from === f.id && d.sessionId !== f.lead, (d) => promote(f, d.sessionId)),
      // Drop the lead back into the flight to stand it down.
      dropZone(el("section", { class: "rack" },
        el("h2", {}, el("span", {}, "Flight"), el("span", { class: "n" }, String(flight.length)),
          el("span", { class: "spacer" }),
          el("button", { type: "button", class: "ghost", onclick: (e) => { e.stopPropagation(); pickSession(f, (s) => saveFormation(f.id, { members: [...f.members, s.sessionId] }), "Add to the flight"); } }, "add a session"),
          newSessionButton(f, "member")),
        flight.length || starting("member").length
          ? el("div", { class: `rack-strips${flight.filter((x) => opened.has(x.key)).length > 1 ? " grid" : ""}` }, ...flight.map((s) => strip(s, model.byClaudeId.get(s.claudeId), false, "working")), ...starting("member").map(startingSlot))
          : el("p", { class: "muted small cc-empty" }, "Nothing flying with it yet. Drop a strip here, or start one.")),
        (d) => d.from === f.id && d.sessionId === f.lead, (d) => demote(f, d.sessionId)),
      // A slot whose session has left the listing is not a row above, so the count says "more" and where it went.
      gone ? el("p", { class: "muted small cc-empty" }, gone === 1 ? "1 more session flew in this formation and is gone from the session list; the formation keeps its slot." : `${gone} more sessions flew in this formation and are gone from the session list; the formation keeps their slots.`) : null,
      // No instructions here. Dragging a strip is learned the first time and the line was then
      // permanent furniture at the bottom of every formation; the tab titles still say it.
      el("div", { class: "forms-foot" },
        el("span", { class: "spacer" }),
        el("button", { type: "button", class: "ghost", onclick: () => disband(f) }, "disband this formation")));
  };

  /** The columns' labels, the strip's own grid, after whatever heads the first column. */
  const rackHead = (first) => el("div", { class: "rack-head" }, first,
    el("span", { class: "rack-col" }, "State"), el("span", { class: "rack-col" }, "When"), el("span", { class: "rack-col where" }, "Where / progress"));
  /** One of the workspace's groups: a rack of rows already drawn. */
  const rack = (name, rows, cls = "") =>
    rows.length
      ? el("section", { class: `rack ${cls}` },
          rackHead(el("h2", {}, cls === "needs" ? jetSvg("jet-glyph band") : null, el("span", {}, name), el("span", { class: "n" }, String(rows.length)))),
          // The same rule as a formation's flight: past one open strip the rack shares columns.
          el("div", { class: `rack-strips${rows.filter((x) => x.classList.contains("open")).length > 1 ? " grid" : ""}` }, ...rows))
      : null;
  /** Every session a mission spawned, by id, with the whole name its 60-character listing name lost. */
  const missionAgents = () => new Map([...agentsByMission()].map(([id, a]) => [id, a.name]));
  const spawned = (s, agents) => agents.has(s.claudeId) || /^(RIO|Wingman|walkthrough|summary|breakdown) ·/.test(s.title) || missions.some((m) => belongsTo(m, s.title));
  /** The bucket a time falls in, which is how a person remembers it. */
  const whenBucket = (at) => {
    if (!at) return "Older";
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
    return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days <= 7 ? "Past 7 days" : days <= 14 ? "Past 14 days" : days <= 30 ? "Past 30 days" : "Older";
  };
  /** What has ended, in this project. Formations with nothing live are here too, off the tab row. */
  const archiveParts = (proj, sessions) => ({
    done: sessions.filter((s) => settled(s, s.record)),
    over: missions.filter((m) => isEnded(m.status)),
    closed: [...model.parents.keys()].map((id) => model.records.find((r) => r.id === id)).filter((r) => r && recordInProject(proj, r) && !formationAlive(r)),
  });
  /** The Archive tab: everything that has ended, newest first, the person's own by default. Only the rows on show are drawn. */
  const archiveView = () => {
    const agents = missionAgents();
    // A mission's agents are its crew, not loose rows beside it: they take the mission's date and
    // follow its row, newest first. `ended` orders inside the group, the mission's own row on top.
    const entries = [
      ...archived.done.map((s) => {
        const named = agents.has(s.claudeId) && !all.names?.[s.sessionId] ? { ...s, title: agents.get(s.claudeId) } : s;
        const agent = spawned(s, agents);
        const mission = missionOf(s);
        const crew = agent ? mission : null;
        const record = s.record ?? model.byClaudeId.get(s.claudeId);
        const draw = () => strip(named, record, false, "done");
        return { at: crew ? missionAt(crew) : s.at, ended: s.at, group: crew?.id, crew, agent, text: `${named.title} ${stripState(s, record).state} ${mission?.name ?? whereText(s, true, false)}`, draw: crew ? () => crewStrip(draw()) : draw };
      }),
      ...archived.over.map((m) => ({ at: missionAt(m), ended: Infinity, group: m.id, agent: false, text: `${m.name} ${missionWord(m)}`, draw: () => missionRow(m) })),
      ...archived.closed.map((r) => ({ at: Date.parse(r.ended ?? r.started ?? ""), agent: false, text: `${r.loop} ${r.status}`, draw: () => ghost(r) })),
    ].sort((a, b) => (b.at || 0) - (a.at || 0) || (a.group ?? "").localeCompare(b.group ?? "") || (b.ended || 0) - (a.ended || 0));
    const spawnedCount = entries.filter((e) => e.agent).length;
    const list = el("div", { class: "rack-strips" });
    const said = el("span", { class: "muted small", role: "status" });
    const none = el("p", { class: "archive-none" });
    const head = rackHead(el("span", { class: "rack-col name" }, "Session"));
    const more = el("button", { type: "button", class: "rack-verb", onclick: () => { archiveShown += ARCHIVE_PAGE; show(); } }, "show more");
    const showAgents = spawnedCount ? el("button", { type: "button", class: "rack-verb", "aria-pressed": String(archiveAgents), onclick: () => { archiveAgents = !archiveAgents; archiveShown = ARCHIVE_PAGE; paint(); } }, archiveAgents ? "hide mission agents" : `show ${spawnedCount} mission agents`) : null;
    /** The query's matches or, without one, the person's own sessions unless agents are asked for. */
    const show = () => {
      const q = archiveQuery.trim().toLowerCase();
      const hits = entries.filter((e) => (q ? e.text.toLowerCase().includes(q) : archiveAgents || !e.agent));
      const rows = [];
      let bucket = null;
      let group = null;
      for (const e of hits.slice(0, archiveShown)) {
        const when = whenBucket(e.at);
        if (when !== bucket) { bucket = when; rows.push(el("h2", { class: "archive-when" }, when)); }
        // Crew whose mission's row is not above them (a live mission's row is on the rack; find may skip one) are headed by its name.
        if (e.crew && group !== e.group) rows.push(el("p", { class: "archive-crew" }, e.crew.name, el("i", {}, missionWord(e.crew))));
        group = e.group ?? null;
        rows.push(e.draw());
      }
      list.replaceChildren(...rows);
      more.hidden = hits.length <= archiveShown;
      said.textContent = hits.length ? `${Math.min(hits.length, archiveShown)} of ${hits.length === entries.length ? entries.length : `${hits.length} found, ${entries.length}`}` : "";
      none.textContent = hits.length ? "" : q ? `Nothing in the archive says "${archiveQuery.trim()}".` : "Nothing here but what the missions spawned.";
      none.hidden = Boolean(hits.length);
      head.hidden = !hits.length;
      if (showAgents) showAgents.hidden = Boolean(q);
    };
    const find = el("input", { type: "text", class: "rack-find", placeholder: "find in the archive", "aria-label": "find in the archive", value: archiveQuery,
      oninput: (e) => { archiveQuery = e.target.value; archiveShown = ARCHIVE_PAGE; show(); } });
    // A live mission's formation is its crew between agents, not finished work.
    const dead = formations.filter((f) => !onTabRow(f));
    show();
    return el("section", { class: "cc-project" },
      el("div", { class: "archive-tools" }, find, showAgents, said),
      el("section", { class: "rack archive", "aria-label": "Archive" }, head, none, list, more),
      dead.length ? el("nav", { class: "archive-formations", "aria-label": "Finished formations" }, el("span", {}, "Finished formations"), ...dead.map((f) => el("button", { type: "button", class: "rack-verb", onclick: () => showFormation(f.id) }, f.name))) : null);
  };
  /**
   * The way back to every live mission and the way to start one, on the first screen of every tab.
   * A mission already drawn as a strip on the tab is not linked again: the Rack draws every live
   * one, and a crew tab its own (one thing, one place).
   */
  const missionNav = (active) => {
    const own = active && crewMissionOf(active);
    return missionLinks(el, ctx.projectId, active ? missions.filter((m) => m !== own) : [],
      el("button", { type: "button", class: "rack-verb", title: "for work too big for one session and too shaped to hand over cold: the Strike Lead interviews you, plans it into milestones, and flies it once you approve", onclick: newMission }, "open a mission"),
      el("button", { type: "button", class: "rack-verb", title: "sit the CAG down: one conversation, many ideas, one dated document under deliverables/brainstorms/", onclick: brainstorm }, "brainstorm"));
  };
  /** A live mission's crew tab opens on the mission it flies for: its tab is named after it, so that is what a person came looking for. */
  const crewMissionOf = (f) => missions.find((x) => x.formation === f.id && !isEnded(x.status));
  const crewMission = (f) => {
    const m = crewMissionOf(f);
    return m ? el("section", { class: "cc-project" }, rack("Mission", [missionRow(m)], "crew-mission")) : null;
  };
  const strips = (sessions, full, band) => sessions.map((s) => strip(s, s.record ?? model.byClaudeId.get(s.claudeId), full, band));

  /**
   * Missions live here rather than on the board (which only links to them), because a mission is
   * a bundle of sessions and this is the page that holds those. The lamp follows the mission's own
   * word, the one its page shows above the rail: what wants you wears the reticle and sorts above
   * everything else, the way any other waiting thing does.
   */
  /** What the status says beyond the word, for the note column when nothing has gone wrong. */
  const MISSION_SAYS = {
    interviewing: "the Strike Lead is interviewing you",
    planned: "waiting on your approval",
    flying: "flying",
    // blocked adds nothing here: its word already says it wants you, and its reason sits under the line.
    paused: "paused",
    review: "ready to walk and close",
  };

  /** A strip that is a link to its own page: the article shell, with click and keyboard opening it, around a strip line and whatever sits under it. */
  const pageStrip = ({ status, title, open, key }, ...children) => el("article", {
    class: `strip ${status}${status === "done" ? " finished" : ""}${status === "waiting" || status === "blocked" ? " full" : ""}`,
    "data-key": key,
    title,
    onclick: (e) => { if (!e.target.closest("button, input, summary, .strip-asks")) open(); },
  }, ...children);


  const oldMission = (m) => Date.now() - missionAt(m) > OLD_MISSION;
  /** A mission's asks under its strip. One past a week folds to a line, so what is old cannot fill the screen over what is live. */
  const missionAsks = (m) => {
    if (!m.questions?.length) return [];
    const old = oldMission(m);
    // A lone ask's title is the fold's summary, so it is not said again inside.
    const lines = questionLines(m, { el, post, refresh: load, projectId: ctx.projectId, titled: !old || m.questions.length > 1 });
    if (!old) return lines;
    const fold = el("details", { class: "strip-asks", ontoggle: (e) => { if (e.target.open) asksOpen.add(m.id); else asksOpen.delete(m.id); } },
      el("summary", {}, icon("chevron"), m.questions.length === 1 ? m.questions[0].title : `${m.questions.length} asks: ${m.questions[0].title}`), ...lines);
    fold.open = asksOpen.has(m.id);
    return [fold];
  };

  /** The sessions stopped at a prompt that this mission's row speaks for. */
  const heldBy = (m) => model.sessions.filter((s) => WANTS_YOU.test(s.status ?? "") && missionOf(s)?.id === m.id);

  /**
   * `held` is the agents stopped at a prompt this row speaks for, handed in only by the Rack's Needs
   * you. Anywhere else those agents have a row of their own (a strip in Needs you, a crew's Flight),
   * so the mission does not say them a second time.
   */
  const missionRow = (m, held = []) => {
    const tasks = m.milestones.flatMap((x) => x.tasks);
    const passed = tasks.filter((t) => t.status === "passed").length;
    const merged = m.milestones.filter((x) => x.merged).length;
    const status = lampOf(m);
    const href = missionHref(ctx.projectId, m);
    const openMission = () => { location.href = href; };
    // What it says of itself fits the state column; a reason is a sentence, and sits under the line.
    const over = isEnded(m.status);
    const why = over ? null : m.escalation ?? m.trouble ?? null;
    return pageStrip({ status, title: `${m.name} · ${missionWord(m)}`, open: openMission, key: `mission:${m.id}` }, stripLine({
      status,
      name: stripName(m.name, openMission),
      state: missionWord(m),
      note: over ? null : MISSION_SAYS[m.status] ?? null,
      when: age(missionAt(m)),
      where: [tasks.length ? `${passed}/${tasks.length} tasks · ${merged}/${m.milestones.length} milestones` : (m.repos ?? []).map((r) => r.label).join(" · "), m.diffstat].filter(Boolean).join(" · "),
      acts: openAct("open this mission", openMission),
    }), why || held.length ? el("div", { class: "strip-say" },
      // With no reason of its own, the row says which agent holds it, so `open that session` names where it goes.
      sayLine("why", el("span", {}, why ?? `${held.length === 1 ? held[0].title : `${held.length} sessions`} ${held.length === 1 ? "is" : "are"} stopped at a prompt.`, ...held.map((x) => el("button", { type: "button", class: "rack-verb say-verb", onclick: () => openFull(x) }, "open that session")))),
      ...held.filter((x) => x.lastReply).map((x) => sayLine("claude", text(clip(plain(x.lastReply), 260))))) : null, ...missionAsks(m));
  };

  /* The brainstorms, and where each one stands on its way to the board. The verbs live on the breakdown page. */
  const WAITING = "proposal waiting";
  const BRAINSTORM_SAYS = { "not broken down": "written; nothing proposed yet", proposing: "a CAG is proposing items", "proposal waiting": "a proposal is waiting at the gate", "broken down": "on the board" };
  /** A brainstorm as a strip. One with a proposal at the gate is waiting on the pilot, which is what the reticle means, and it sits in Needs you; the rest are the brainstorms' own rack. */
  const brainstormRow = (b) => {
    const href = `/breakdown.html?project=${encodeURIComponent(ctx.projectId)}&file=${encodeURIComponent(b.file)}`;
    const open = () => { location.href = href; };
    const status = b.state === "broken down" ? "done" : b.state === "proposing" ? "busy" : b.state === WAITING ? "waiting" : "idle";
    return pageStrip({ status, title: `${b.title} · ${BRAINSTORM_SAYS[b.state] ?? b.state}`, open, key: `brainstorm:${b.file}` }, stripLine({
      status,
      name: stripName(b.title, open),
      state: b.state === "broken down" ? "on the board" : b.state,
      when: b.approved ? `approved ${b.approved}` : null,
      where: b.parsed ? `${b.parsed.items.length} proposed · ${b.parsed.already.length} already there` : b.file.replace(/^deliverables\/brainstorms\//, ""),
      acts: openAct(b.state === WAITING ? "open the breakdown gate" : "open the breakdown", open),
    }), b.parsed?.problems?.length ? el("div", { class: "strip-say" }, sayLine("why", text(clip(b.parsed.problems[0], 180)))) : null);
  };
  const brainstormsRack = () => {
    const rest = brainstorms.filter((b) => b.state !== WAITING);
    return rest.length
      ? el("section", { class: "rack brainstorms" }, el("h2", {}, el("span", {}, "Brainstorms"), el("span", { class: "n" }, String(rest.length))), el("div", { class: "rack-strips" }, ...rest.map(brainstormRow)))
      : null;
  };

  /** The CAG in a terminal. It reads and writes documents and runs nothing; the tracker is not touched until a breakdown is approved. */
  const brainstorm = async () => {
    const topic = await ask({ title: "Brainstorm with the CAG", body: "Many ideas, no structure, one dated document for the conversation. Nothing lands on the board from it until you break it down. What is it about?", confirm: "sit down", field: { placeholder: "the topic" } });
    if (!topic) return;
    openTerminal({ kind: "cag", topic, title: `CAG · ${topic}` });
  };

  const newMission = async () => {
    const name = await ask({ title: "Open a mission", body: "A mission is a bounded multi-feature effort: the Strike Lead interviews you, plans it into milestones, and flies it once you approve. Give it a name.", confirm: "next", field: { placeholder: "what this mission is called" } });
    if (!name) return;
    // The templates are read before the question, so a list that cannot be read is said and no card is guessed.
    let templates;
    try {
      templates = await api(`/api/workflows?project=${encodeURIComponent(ctx.projectId)}`);
    } catch (err) {
      return failed("read the templates", err);
    }
    const items = templates.map((t) => ({ value: t.id, name: t.name, description: t.description, note: t.unverified ? "unverified: stays on its mission branch" : undefined, error: t.error }));
    const answer = await ask({ title: "What do you want done?", body: "One line is enough, and one line is all it gets. The Strike Lead will not plan off it: it interviews you first.", confirm: "open the interview", field: { placeholder: "the line you would open a session with" }, choices: { items, selected: "mission" } });
    if (!answer) return;
    const { text: brief, choice: template } = answer;
    try {
      const { mission } = await post(`/api/missions?project=${encodeURIComponent(ctx.projectId)}`, { name, brief, template });
      location.href = missionHref(ctx.projectId, mission);
    } catch (err) {
      failed("open the mission", err);
    }
  };

  const recordInProject = (proj, r) => (proj ? r.project === proj.id || r.project === proj.name : !r.project || !all.projects.some((p) => p.id === r.project || p.name === r.project));
  const formationAlive = (r) => Boolean(sessionForRecord(r)) || (model.parents.get(r.id) ?? []).some((c) => sessionForRecord(c));

  const projectSection = (proj, sessions) => {
    const used = new Set();
    const formations = [];
    for (const parentId of model.parents.keys()) {
      const parentRecord = model.records.find((r) => r.id === parentId);
      if (parentRecord && recordInProject(proj, parentRecord) && formationAlive(parentRecord)) formations.push(formation(parentRecord, used));
    }
    // A live mission's own sessions sit under its row, not loose in a rack beside it. One stopped at
    // a prompt stays in Needs you, where it is loudest, unless the mission's row speaks for it.
    const crews = new Map();
    for (const s of sessions) {
      if (used.has(s.key) || finished(s.status) || WANTS_YOU.test(s.status ?? "")) continue;
      const m = missionOf(s);
      if (!m || isEnded(m.status)) continue;
      crews.set(m.id, [...(crews.get(m.id) ?? []), s]);
      used.add(s.key);
    }
    // The crew are lines under the mission's lifted strip: the mission is the one thing in the group.
    const withCrew = (m, held) => (crews.has(m.id)
      ? el("div", { class: "cc-crew" }, missionRow(m, held), ...crews.get(m.id).map((s) => crewStrip(strip(s, s.record ?? model.byClaudeId.get(s.claudeId), false, "working"))))
      : missionRow(m, held));
    const loose = sessions.filter((s) => !used.has(s.key)).sort((a, b) => (rank[a.status] ?? 4) - (rank[b.status] ?? 4) || (b.at ?? 0) - (a.at ?? 0));
    const is = (...st) => (s) => st.includes(s.status);
    const shells = loose.filter((s) => s.isShell && s.status === "shell");
    const blocked = loose.filter(is("waiting", "blocked"));
    const busy = loose.filter(is("busy", "running"));
    const idle = loose.filter((s) => !blocked.includes(s) && !busy.includes(s) && !finished(s.status) && !shells.includes(s));
    // An ended session still owed a review is filed by the review: one that wants you, or one still at work.
    const owed = loose.filter((s) => owesReview(s, s.record));
    const reviewHeld = owed.filter((s) => reviewWantsYou(s.record));
    const reviewing = owed.filter((s) => !reviewHeld.includes(s));
    // Between turns for under an hour is a conversation you are in the middle of; it is your move.
    const recent = idle.filter((s) => s.at && Date.now() - s.at <= HOUR);
    // Of those, the ones Claude ended on a question want an answer; the rest want reading.
    const asking = recent.filter(asksYou);
    const replied = recent.filter((s) => !asking.includes(s) && s.lastReply);
    // Idle past the hour is a tab you have moved on from, which is stale here.
    const stale = idle.filter((s) => !asking.includes(s) && !replied.includes(s)).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    const byLamp = (a, b) => (rank[lampOf(a)] ?? 4) - (rank[lampOf(b)] ?? 4);
    const mine = [...missions].sort(byLamp);
    // A mission is one strip, in one group, its questions under it (the rack rule: a state belongs to one rack).
    // Needs you is everything that asks you something (a mission at review asks for its walk and
    // its close); Ready to review is a session that replied and has something to read.
    const live = mine.filter((m) => !isEnded(m.status));
    const wanting = live.filter((m) => (m.questions?.length || m.word === "waiting for you" || m.word === "error" || m.status === "review")).sort((a, b) => oldMission(a) - oldMission(b));
    const flying = live.filter((m) => !wanting.includes(m));
    // An agent holding a mission in this rack is said on that mission's row: one event, one row.
    // So is a RIO at a prompt on its Wingman's row, and that row on the mission's when the mission holds the RIO.
    const heldOf = new Map(wanting.map((m) => [m, heldBy(m)]));
    const spokenFor = new Set([...heldOf.values()].flat());
    const reviewers = new Map(reviewHeld.map((s) => [s, reviewerAt(s, s.record)]));
    const asked = new Set(reviewers.values());
    const needs = [...strips(blocked.filter((s) => !spokenFor.has(s) && !asked.has(s)), true, "needs"), ...strips(reviewHeld.filter((s) => !spokenFor.has(reviewers.get(s))), true, "needs"), ...wanting.map((m) => withCrew(m, heldOf.get(m))), ...brainstorms.filter((b) => b.state === WAITING).map(brainstormRow), ...strips(asking, true, "action")];
    const working = [...strips(busy, true, "working"), ...strips(reviewing, true, "working"), ...formations, ...strips(shells, false, "working"), ...flying.map((m) => withCrew(m))];
    const review = strips(replied, true, "action");
    // No project heading: the bar already names the project, and every group carries its own
    // count. Four groups, always in this order, then the brainstorms.
    return el(
      "section",
      { class: "cc-project" },
      // With the session list unreadable, "no sessions" would be a claim the page cannot make.
      !sessionsFailed && !sessions.some((s) => !settled(s, s.record)) && !formations.length && !live.length
        ? emptyStart("No sessions in this project.", el("button", { type: "button", class: "primary", onclick: () => openTerminal({ kind: "new", title: `claude · ${ctx.project?.name ?? ctx.projectId}` }) }, "start a session"))
        : null,
      rack("Needs you", needs, "needs"),
      rack("Working", working, "working"),
      rack("Ready to review", review, "review"),
      // Idle is a live session you have moved on from, which is still yours to go back to; only what has ended is archived.
      rack("Idle", strips(stale, false, "stale"), "idle"),
      brainstormsRack(),
    );
  };

  /**
   * Every paint rebuilds the racks, so arriving is decided by key, not by node: a strip whose key
   * was not on the page last time rises into it, and nothing that was already there moves. The
   * first paint is what the page opened on, so nothing rises then.
   */
  let seenKeys = null;
  const markArrivals = (sections) => {
    const now = new Set();
    for (const s of sections) for (const node of s.querySelectorAll(".strip[data-key]")) {
      now.add(node.dataset.key);
      if (seenKeys && !seenKeys.has(node.dataset.key) && !node.closest(".rack.archive")) node.classList.add("arrived");
    }
    seenKeys = now;
  };

  const paint = () => {
    agentIndex = null;
    if (!all) return;
    model = assemble(all);
    // One project at a time. Maverick is opened on a project; sessions running somewhere else
    // are that project's business, not this page's.
    const mine = model.sessions.filter((s) => s.project === ctx.projectId);
    const proj = all.projects.find((p) => p.id === ctx.projectId) ?? null;
    archived = archiveParts(proj, mine);
    ctx.filterRoot?.replaceChildren(formationTabs());
    const active = formations.find((f) => f.id === activeFormation);
    if (activeFormation && !active) activeFormation = null;
    const section = archiveOpen ? archiveView() : active ? formationView(active) : projectSection(proj, mine);
    const sections = section ? [archiveOpen || !active ? null : crewMission(active), section].filter(Boolean) : [el("p", { class: "muted small cc-empty" }, "no sessions in this project")];
    markArrivals(sections);
    const trouble = sessionsFailed ? el("div", { class: "cc-trouble", role: "alert" },
      el("p", {}, `The session list could not be read: ${sessionsFailed.message}. Missions and brainstorms below are current; sessions are not shown.`),
      el("button", { type: "button", onclick: () => load() }, "try again")) : null;
    const nav = archiveOpen ? null : missionNav(active);
    root.replaceChildren(...[trouble, nav, ...sections].filter(Boolean));
    // Every open pane's head carries live state (lamp, status, timing), so they follow the model.
    for (const p of panes.values()) {
      paintHead(p);
      // A session stopped at a prompt is the one moment you certainly want its controls, so an
      // open pane reaches for them itself rather than making you ask twice. Only where we own
      // the pty: resuming a session that lives in someone else's terminal would start a second
      // claude on it, which is not a thing to do behind the pilot's back.
      const wants = WANTS_YOU.test(p.session.status ?? "");
      if (p.inline && !p.stickPane && wants && ownPty(p.session)) takeTheStick(p);
      // The registry knowing it is waiting is the dependable signal; the grid holds the question.
      if (wants && p.stickTerm) catchPrompt(p);
      if (!wants && p.promptCard) clearPrompt(p);
    }
    // A repaint rebuilds the racks, so a pane whose strip is no longer drawn has nothing to
    // live in: the session keeps running, the pane does not. Its terminal is detached, not ended.
    for (const p of [...panes.values()]) if (p.inline && !p.node.isConnected) destroyPane(p);
    // In a window opened to work in, the caret belongs in the field without being asked for.
    // Here rather than in paintComposer, which runs before the pane is attached to anything.
    // Re-asserted on every paint rather than once: a repaint detaches and re-appends the pane,
    // which blurs whatever was in it, so a one-shot focus survives until the first poll and no
    // longer. Only when nothing else holds focus, so it never takes the caret off you.
    const idle = !document.activeElement || document.activeElement === document.body;
    if (bare && idle) {
      for (const p of panes.values()) {
        if (!p.inline || p.stickPane) continue;
        p.composer.querySelector("textarea")?.focus();
        break;
      }
    }
    refitAll();
  };
  /* ---------- the session pane: one conversation, in a strip or full screen ----------
     One implementation, two hosts. A pane owns a session's transcript, its composer and, when
     you take the stick, its terminal. Full screen is a pane in an overlay; a formation expands
     a pane inside the strip it belongs to, which is how several run at once. */

  const chip = (t) => el("span", { class: `tool-chip ${t.kind ?? ""}`, title: t.gloss }, el("b", {}, t.name), t.gloss ? text(` ${clip(t.gloss, 64)}`) : null);

  /** A duration in words: seconds under a minute, then minutes and seconds, then hours. */
  const took = (ms) => {
    if (!(ms > 0)) return "";
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
    return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  };
  const between = (a, b) => (a && b ? Date.parse(b) - Date.parse(a) : 0);

  /* What a fold did, in words, the kinds that change something first; the order here is the order on the line. */
  const WORDS = { edit: "edited", test: "tested", run: "ran", agent: "sent out", read: "read", search: "searched", web: "fetched", other: "called" };
  const LOUD = new Set(["edit", "test", "run", "agent"]);
  const kindOf = (t) => t.kind ?? "other";
  const workWords = (tools) => Object.entries(WORDS).map(([k, w]) => [w, tools.filter((t) => kindOf(t) === k).length]).filter(([, n]) => n).map(([w, n]) => `${w} ${n}`).join(" · ");

  /** A reply in the console's format: its sections as labelled blocks, the TL;DR last and set apart. */
  const replyNodes = (e) => {
    const { lead, sections } = e.reply;
    const ordered = [...sections.filter((s) => s.label !== "TL;DR"), ...sections.filter((s) => s.label === "TL;DR")];
    return [
      lead ? renderMd(lead, { project: ctx.projectId }) : null,
      el("div", { class: "reply" }, ...ordered.map((s) => el("div", { class: `sec ${s.label.toLowerCase().replace(/\W+/g, "")}` }, el("span", { class: "lbl" }, s.label), renderMd(s.body || "nothing", { project: ctx.projectId })))),
    ];
  };

  /** Fold a run of tool-only turns into one block whose summary says what was done and how long it took. */
  const turnNodes = (events) => {
    const nodes = [];
    let work = null;
    let lastPrompt = null;
    const flushWork = () => {
      if (!work) return;
      // Loud chips first, so an edit or a test run is the first thing in an opened fold.
      const chips = [...work.tools.filter((t) => LOUD.has(kindOf(t))), ...work.tools.filter((t) => !LOUD.has(kindOf(t)))];
      const details = el("details", { class: `turn work${chips.length && LOUD.has(kindOf(chips[0])) ? " loud" : ""}` },
        el("summary", {}, el("span", { class: "kinds" }, workWords(work.tools)), el("span", { class: "t" }, took(between(work.t, work.last))), el("span", { class: "t" }, timeOf(work.t))),
        el("div", { class: "chips" }, ...chips.map(chip)));
      nodes.push(details);
      work = null;
    };
    for (const e of events) {
      if (e.role === "assistant" && !e.text && e.tools?.length) {
        work ??= { t: e.t, last: e.t, tools: [] };
        work.last = e.t;
        work.tools.push(...e.tools);
        continue;
      }
      if (e.role === "user" && !e.text && e.results && !e.interrupted) continue; // tool results feed the same fold
      flushWork();
      if (e.role === "system") {
        nodes.push(el("details", { class: "turn system" }, el("summary", {}, e.label, el("span", { class: "t" }, timeOf(e.t))), el("pre", {}, e.text ?? "")));
        continue;
      }
      if (e.interrupted) {
        nodes.push(el("div", { class: "turn interrupted" }, "interrupted", el("span", { class: "t" }, timeOf(e.t))));
        continue;
      }
      if (e.role === "user") {
        lastPrompt = e.t;
        nodes.push(el("div", { class: "turn user" }, el("span", { class: "who" }, "you", el("span", { class: "t" }, timeOf(e.t))), renderMd(e.text ?? "", { project: ctx.projectId })));
      } else {
        const body = e.reply ? replyNodes(e) : [renderMd(e.text ?? "", { project: ctx.projectId })];
        const tools = e.tools?.length ? el("div", { class: "chips" }, ...e.tools.map(chip)) : null;
        // How long the turn took, from the prompt that started it; a reply is also the end of the work above it.
        const turnTook = took(between(lastPrompt, e.t));
        nodes.push(el("div", { class: "turn claude" }, el("span", { class: "who" }, "claude", turnTook ? el("span", { class: "t" }, `after ${turnTook}`) : null, el("span", { class: "t" }, timeOf(e.t))), ...body, tools));
      }
    }
    flushWork();
    return nodes;
  };

  /**
   * The clock on a session that is still working: how long since its last event, ticking. It
   * is the one thing on the page that moves without a transcript line behind it, so it is
   * owned by the pane and stopped with it.
   */
  const paintClock = (p) => {
    p.clock?.remove();
    const last = p.events.at(-1)?.t;
    if (!last || !/^(busy|running)$/.test(liveSession(p)?.status ?? "")) {
      // Nothing to tick; the next page of events starts the clock again if the session is back at work.
      window.clearInterval(p.ticker);
      p.ticker = null;
      return;
    }
    p.clock = el("div", { class: "turn clock" }, lamp("busy"), el("span", {}, `working · ${took(Date.now() - Date.parse(last)) || "0s"} since the last event`), el("span", { class: "t" }, timeOf(last)));
    p.list.append(p.clock);
    p.ticker ??= window.setInterval(() => paintClock(p), 1000);
  };

  /** Every pane alive on the page, by session key. A strip's pane and the overlay's are the same thing. */
  const panes = new Map();
  let full = null; // the pane that is full screen, if one is

  const liveSession = (p) => model?.sessions.find((s) => s.key === p.key) ?? p.session;

  /** The two states that want the pilot; the lamp draws them as a reticle for the same reason. */

  /** A session we can type into: one of our own ptys, or a background agent we can attach to. */
  const ownPty = (s) => Boolean(s.terminalId) || s.kind === "background";

  const paintHead = (p) => {
    const s = (p.session = liveSession(p));
    if (s.isShell) {
      p.head.replaceChildren(
        el("span", { class: "meta" }, el("span", { class: "k" }, "shell"), el("span", {}, s.cwd.replace(/^\/Users\/[^/]+\//, "~/"))),
        el("span", { class: "spacer" }),
        endButton(s, "ghost end-long", true),
        el("button", { type: "button", class: "ghost icon-btn dismiss", "aria-label": p.inline ? "collapse this shell" : "close this view", title: p.inline ? "collapse back to the strip; the shell keeps running" : "close this view; the shell keeps running", onclick: () => (p.inline ? collapse(p.key) : closeFull()) }, icon("close")),
      );
      return;
    }
    const stick = p.stickPane
      ? el("button", { type: "button", class: "ghost", title: "put the terminal away and read the conversation", onclick: () => dropTheStick(p) }, "back to the conversation")
      : el("button", { type: "button", class: p.inline ? "ghost" : "primary", title: "type into this session's own terminal", onclick: () => takeTheStick(p) }, "Take the stick");
    // Top right is where every interface puts dismiss, so that is all it may do here.
    const dismiss = el("button", { type: "button", class: "ghost icon-btn dismiss", "aria-label": p.inline ? "collapse this session back to its strip" : "close this view; the session keeps running", title: p.inline ? "collapse back to the strip; the session keeps running" : "close this view; the session keeps running", onclick: () => (p.inline ? collapse(p.key) : closeFull()) }, icon("close"));
    // Inline, the strip line directly above already names the session, its state, its timing,
    // where it lives and the three verbs. Repeating all of that would be a second header saying
    // what the first one said, so the pane keeps only what the strip has no column for.
    const parts = p.inline
      ? [el("span", { class: "spacer" }), stick, dismiss]
      : [
          lamp(s.status),
          el("h2", { title: s.title }, p.title ?? s.title),
          el("span", { class: "meta" }, el("span", { class: "k" }, s.status), s.waitingFor ? el("span", {}, s.waitingFor) : null, el("span", {}, whereText(s)), el("span", { class: "mono" }, s.sessionId.slice(0, 8))),
          el("span", { class: "spacer" }),
          endButton(s, "ghost end-long", true),
          stick,
          dismiss,
        ];
    // replaceChildren does not drop nulls the way el() does: one would be painted as "null".
    p.head.replaceChildren(...parts.filter(Boolean));
  };

  /**
   * The transcript, pushed rather than asked for. Claude Code writes a line per message block as
   * it goes, so a reply lands here within a beat of being written instead of on the next poll.
   * If the stream cannot be opened the pane falls back to asking, because a pane that shows
   * nothing is worse than one that is a couple of seconds behind.
   */
  const openTranscriptStream = (p) => {
    const q = `cwd=${encodeURIComponent(p.session.cwd)}&session=${encodeURIComponent(p.session.sessionId)}&from=0`;
    try {
      const src = new EventSource(`/api/transcript/stream?${q}`);
      src.onmessage = (e) => {
        if (p.dead) return;
        try {
          applyPage(p, JSON.parse(e.data));
        } catch {
          /* a half-written frame: the next one carries the same events */
        }
      };
      src.onerror = () => {
        // EventSource reconnects on its own; a run of failures means falling back to polling.
        if (p.dead || p.timer) return;
        p.timer = window.setInterval(() => pullTranscript(p).catch(() => {}), 2500);
      };
      p.stream = src;
    } catch {
      p.timer = window.setInterval(() => pullTranscript(p).catch(() => {}), 2500);
      pullTranscript(p).catch(() => {});
    }
  };

  /** Fold one page of events into the pane, wherever it came from. */
  const applyPage = (p, page) => {
    if (page.title && !p.title) {
      p.title = page.title;
      paintHead(p);
    }
    p.offset = page.offset;
    if (!page.events.length) return;
    const view = p.scroller;
    // Reading further up is a position worth keeping. Replacing the list empties it for an
    // instant, which clamps scrollTop to zero, and nothing ever put it back: every new message
    // block threw you to the very top of the conversation. Streaming made it constant, because
    // blocks now land every second or so rather than every poll.
    const following = view.scrollHeight - view.scrollTop - view.clientHeight < NEAR_BOTTOM;
    const held = view.scrollTop;
    // Re-render from the last unfinished fold so consecutive tool turns keep merging.
    p.events.push(...page.events);
    p.list.replaceChildren(...turnNodes(p.events));
    if (p.list.childElementCount === 0) p.list.append(el("p", { class: "muted cc-empty" }, "the transcript is empty so far"));
    paintClock(p);
    // New turns land below, so everything above the held offset is unchanged and it still points
    // at what you were reading.
    view.scrollTop = following || p.first ? view.scrollHeight : held;
    p.first = false;
  };

  const pullTranscript = async (p) => {
    if (p.busy || p.dead) return; // one read in flight at a time, or the first (widening) read is appended twice
    p.busy = true;
    let page;
    try {
      page = await api(`/api/transcript?cwd=${encodeURIComponent(p.session.cwd)}&session=${encodeURIComponent(p.session.sessionId)}&from=${p.offset}`);
    } finally {
      p.busy = false;
    }
    if (p.dead) return;
    applyPage(p, page);
  };

  /** Typing into the session. A background session gets a real composer over a headless attach; a terminal's session is reached over its messaging socket. */
  const paintComposer = (p) => {
    const s = p.session;
    const peer = s.kind !== "background" && !s.terminalId; // lives in another terminal
    if (finished(s.status)) {
      p.composer.replaceChildren(el("div", { class: "notice" }, el("span", {}, `This background session has ended. Its conversation stays on disk.`)));
      return;
    }
    const area = el("textarea", { rows: "1", "aria-label": "Message this session", placeholder: "Message this session; Enter sends", title: peer ? `It arrives in ${s.app ?? "its terminal"} as a peer message.` : "It is typed into the session's terminal." });
    // One line until there is more than one line to show. Measuring beats guessing at rows:
    // reset the height first or it only ever ratchets upwards as you delete.
    const grow = () => {
      area.style.height = "auto";
      area.style.height = `${Math.min(area.scrollHeight, Math.round(window.innerHeight * 0.4))}px`;
    };
    area.addEventListener("input", grow);
    const send = async () => {
      const body = area.value.trim();
      if (!body) return;
      area.disabled = true;
      try {
        if (peer) {
          // Another terminal's session: Claude Code's messaging socket, the channel sessions use for each other.
          await post(`/api/sessions/${s.pid}/message`, { text: body });
        } else {
          // A session living in one of Maverick's ptys is typed into through it; a background one through a headless attach.
          const target = s.terminalId ?? (p.stick ??= await createTerminal({ kind: "attach", id: s.claudeId, title: s.title })).id;
          await sendInput(target, body);
          await new Promise((r) => window.setTimeout(r, 180)); // a burst ending in Enter reads as a paste; a beat later it submits
          await sendInput(target, "\r");
        }
        area.value = "";
        grow();
        toast("sent");
      } catch (err) {
        failed("send it", err);
      } finally {
        area.disabled = false;
        area.focus();
      }
    };
    area.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
    acceptDrops(p.composer, (paths) => {
      area.value = `${area.value}${area.value && !area.value.endsWith(" ") ? " " : ""}${paths.join(" ")} `;
      grow();
      area.focus();
    });
    p.composer.replaceChildren(
      el("div", { class: "row" }, area, el("button", { type: "button", class: "primary", onclick: send }, "Send")),
      el("div", { class: "hint" },
        el("span", {}, peer
          ? `Lives in ${s.app ?? "a terminal"}${s.tty ? ` on ${s.tty}` : ""} · sent over its session socket, so Claude reads it as a peer's request under that session's permissions`
          : `Enter sends · Shift+Enter for a new line · drop a file to attach its path${s.terminalId ? " · this session lives in one of Maverick's terminals" : ""}`),
        peer && s.app && s.pid ? el("button", { type: "button", class: "ghost", onclick: async () => { try { await post(`/api/sessions/${s.pid}/focus`); toast(`${s.app} brought to the front: look for ${s.tty ?? "the tab"}`); } catch (err) { failed(`bring ${s.app} to the front`, err); } } }, `open in ${s.app}`) : null,
        null),
    );
    grow();
  };

  /* ---------- the terminal, wearing the interface ----------
     A real emulator is not negotiable: Claude Code drives the alternate screen, addresses the
     cursor and wants raw keys, so the arrows, Ctrl+C and its own permission menus only work if
     something speaks the protocol. What is negotiable is that it look like a terminal. */

  /** Resolve a token to a real colour. Tokens are `color-mix()` as often as hex, so ask the browser. */
  const cssColor = (token) => {
    const probe = el("span");
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  };

  /**
   * The 16 ANSI slots, repainted in the instrument palette. Anything the session colours through
   * them adopts the project's accent rather than a stock red or green.
   */
  const termLook = () => ({
    fontFamily: "JetBrains Mono, Menlo, monospace",
    fontSize: 12.5,
    lineHeight: 1.55,
    letterSpacing: 0.2,
    cursorBlink: true,
    cursorStyle: "bar",
    cursorWidth: 2,
    scrollback: 5000,
    allowTransparency: true,
    theme: {
      background: "rgba(0,0,0,0)", // the pane's own surface shows through; no black gutter
      foreground: cssColor("--ink"),
      cursor: cssColor("--accent"),
      cursorAccent: cssColor("--panel"),
      selectionBackground: cssColor("--accent-dim"),
      black: cssColor("--carbon"),
      red: cssColor("--threat"),
      green: cssColor("--hud"),
      yellow: cssColor("--warn"),
      blue: cssColor("--accent"),
      magenta: cssColor("--accent-hot"),
      cyan: cssColor("--accent-hot"),
      white: cssColor("--ink-soft"),
      brightBlack: cssColor("--ink-ghost"),
      brightRed: cssColor("--threat"),
      brightGreen: cssColor("--hud"),
      brightYellow: cssColor("--gold"),
      brightBlue: cssColor("--accent-hot"),
      brightMagenta: cssColor("--accent-hot"),
      brightCyan: cssColor("--accent-hot"),
      brightWhite: cssColor("--ink"),
    },
  });

  const rgbTriplet = (css) => (css.match(/\d+/g) ?? ["0", "0", "0"]).slice(0, 3).join(";");
  const rgbOf = (css) => (css.match(/\d+/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);

  /** The xterm-256 palette's own arithmetic: a 6×6×6 cube, then a 24-step grey ramp. */
  const xterm256 = (n) => {
    if (n < 16) return null; // the theme already owns these
    if (n > 231) { const v = 8 + (n - 232) * 10; return [v, v, v]; }
    const i = n - 16;
    const step = [0, 95, 135, 175, 215, 255];
    return [step[Math.floor(i / 36) % 6], step[Math.floor(i / 6) % 6], step[i % 6]];
  };

  const LIN = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * LIN(r) + 0.7152 * LIN(g) + 0.0722 * LIN(b);

  /** Hue in degrees, and how saturated it is. A colour under ~0.2 saturation is read as grey. */
  const hueOf = ([r, g, b]) => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (!d) return { h: 0, sat: 0 };
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, sat: max ? d / max : 0 };
  };

  /**
   * 256-colour, folded onto the sixteen this interface actually has.
   *
   * The theme covers slots 0-15 and nothing else: an index above that is drawn from xterm's own
   * stock palette, which no theme reaches, so a tool reaching for 256-colour punched straight
   * through the skin. Rather than leave that hole, each index is resolved to its real rgb and
   * snapped to whichever of our sixteen it is nearest. It costs fidelity, and a gradient will
   * band, but that trade was already made when the sixteen were repainted in the instrument
   * palette: a terminal here should read as one surface, not as two.
   */
  const HUES = [
    [20, "red"], [50, "yellow"], [80, "yellow"], [160, "green"],
    [200, "cyan"], [260, "blue"], [330, "magenta"], [361, "red"],
  ];

  const paletteFold = (theme) => {
    const rgb = (k) => rgbOf(theme[k]);
    // Grey belongs to a ramp, ordered by how far it stands off this pane's own ground.
    const ground = lum(rgbOf(theme.background === "rgba(0,0,0,0)" ? cssColor("--panel") : theme.background));
    const neutrals = ["black", "brightBlack", "white", "brightWhite"]
      .map((k) => rgb(k))
      .sort((a, b) => Math.abs(lum(a) - ground) - Math.abs(lum(b) - ground));
    const fold = new Map();
    for (let n = 16; n < 256; n += 1) {
      const c = xterm256(n);
      const { h, sat } = hueOf(c);
      let pick;
      if (sat < 0.2) {
        // xterm's palette assumes a black ground, so a dark grey there means "dim". Ours is
        // whichever of our neutrals stands off our ground by as little, which holds in both themes.
        const dim = lum(c); // 0 = dimmest against black, 1 = brightest
        pick = neutrals[Math.min(neutrals.length - 1, Math.round(dim * (neutrals.length - 1)))];
      } else {
        const name = HUES.find(([deg]) => h < deg)[1];
        // The brighter half of the cube gets the bright slot, so contrast inside a hue survives.
        pick = rgb(lum(c) > 0.32 ? `bright${name[0].toUpperCase()}${name.slice(1)}` : name);
      }
      fold.set(String(n), pick.join(";"));
    }
    return fold;
  };

  /**
   * Claude Code writes its own colours as truecolor (`38;2;r;g;b`), which walks straight past the
   * palette above: measured against a live pty, its orange arrives as a hardcoded #d77757 no
   * theme can reach. So the handful it hardcodes are substituted in the stream on the way to the
   * renderer. Anything not in the table passes through untouched, which is the safe direction: a
   * colour we have not seen keeps its own value rather than turning into the wrong one.
   */
  const CLAUDE_INK = {
    "215;119;87": "--accent",    // #d77757, the one it signs everything with
    "255;193;7": "--caution",    // #ffc107
    "136;136;136": "--ink-faint", // #888888
    "153;153;153": "--ink-faint", // #999999
  };

  const skinTable = (theme) => ({
    direct: new Map(Object.entries(CLAUDE_INK).map(([from, token]) => [from, rgbTriplet(cssColor(token))])),
    fold: paletteFold(theme),
  });

  /**
   * Truecolor the session hardcoded, swapped for ours; 256-colour above slot 15, snapped to the
   * nearest of ours and rewritten as truecolor so xterm draws our value rather than its own.
   * Anything unrecognised passes through, which is the safe direction.
   */
  const reskin = (chunk, table) =>
    chunk
      .replace(/([34]8;2;)(\d+;\d+;\d+)/g, (whole, lead, rgb) => (table.direct.has(rgb) ? lead + table.direct.get(rgb) : whole))
      .replace(/([34]8);5;(\d+)/g, (whole, lead, n) => (table.fold.has(n) ? `${lead};2;${table.fold.get(n)}` : whole));

  /* ---------- answering a permission prompt without reading a terminal ----------
     Claude Code asks for permission in its TUI, and the question is painted character by
     character across cursor moves, so the raw stream cannot be searched for it: "Do you want"
     never appears contiguously in the bytes. Two things make this tractable anyway. It announces
     itself with a structured desktop notification, which *is* contiguous. And xterm has already
     done the emulation, so the finished question and its options can be read off its buffer
     rather than re-derived. */

  /** `ESC ] 99 ; …p=body;Claude needs your permission BEL`, the notification it emits when it asks. */
  const WANTS_PERMISSION = /\x1b\]99;[^\x07\x1b]*p=body;([^\x07\x1b]*)(?:\x07|\x1b\\)/g;

  /**
   * The tail of the buffer, by its own length. Three windows were wrong before this one. A range
   * around the *cursor* misses everything, because a full-screen TUI parks its cursor in the
   * input line rather than near the question. The viewport alone is not enough either. And
   * viewport arithmetic (`viewportY + rows`) is wrong outright: in a short pane `term.rows` is
   * smaller than the rows xterm still has rendered, so the window ended one line past the
   * question and cut off two of its three choices. The buffer knows how long it is; ask it.
   */
  const RECENT = 120;
  const screenLines = (term) => {
    const b = term.buffer.active;
    const lines = [];
    for (let i = Math.max(0, b.length - RECENT); i < b.length; i += 1) lines.push(b.getLine(i)?.translateToString(true) ?? "");
    return lines;
  };

  /**
   * The question and its numbered choices, off the rendered grid. Read from the bottom up,
   * because a long session has asked before and only the last one is live.
   */
  const readPrompt = (term) => {
    const lines = screenLines(term);
    const at = lines.findLastIndex((l) => /^\s*(?:[❯>]\s*)?Do you want\b.*\?\s*$/.test(l));
    if (at < 0) return null;
    const options = [];
    for (let i = at + 1; i < lines.length; i += 1) {
      const m = lines[i].match(/^\s*[❯>]?\s*(\d+)\.\s+(\S.*?)\s*$/);
      if (m) options.push({ key: m[1], label: m[2] });
      else if (options.length && lines[i].trim() && !/^\s*(Esc|Tab)\b/.test(lines[i])) break;
    }
    return options.length ? { question: lines[at].replace(/^\s*[❯>]\s*/, "").trim(), options } : null;
  };

  /**
   * The same question, as this interface asks things. The terminal stays mounted underneath and
   * keeps working, because the card is a shortcut for the keystroke rather than a replacement
   * for it: anything this cannot parse is still answerable in the terminal itself.
   */
  const showPrompt = (p, ask) => {
    p.promptCard?.remove();
    const card = el("div", { class: "cc-ask", role: "group", "aria-label": "Claude needs your permission" },
      el("p", { class: "cc-ask-q" }, ask.question),
      el("div", { class: "cc-ask-opts" }, ...ask.options.map((o, i) =>
        el("button", {
          type: "button",
          class: i === 0 ? "primary" : "ghost",
          title: o.label,
          onclick: async () => {
            card.classList.add("sent");
            try {
              await sendInput(p.stickTerm.id, `${o.key}\r`);
            } catch (err) {
              failed("answer the prompt", err);
            }
            clearPrompt(p);
          },
        }, clip(o.label, 58)))),
      el("p", { class: "cc-ask-foot" }, "answered in the session's own terminal, below"));
    p.promptCard = card;
    p.body.insertBefore(card, p.body.firstChild);
    refitAll();
  };

  const clearPrompt = (p) => {
    p.promptCard?.remove();
    p.promptCard = null;
    p.asking = false;
    refitAll();
  };

  /** After it announces, the box takes a beat to finish painting, so look a moment later. */
  const catchPrompt = (p) => {
    if (!p.stickTerm || p.promptCard) return;
    window.clearTimeout(p.catchTimer);
    p.catchTimer = window.setTimeout(() => {
      if (!p.stickTerm || p.dead || p.promptCard) return;
      const ask = readPrompt(p.stickTerm.term);
      if (ask) showPrompt(p, ask);
    }, 300);
  };

  /* ---------- living in a terminal ----------
     Selection, copy, paste and find are what separate a terminal you can look at from one you
     can work in. xterm gives the primitives and none of the bindings; these are the bindings. */

  /** Every match for `q` in the buffer, newest last, as {row, col}. */
  const findAll = (term, q) => {
    if (!q) return [];
    const b = term.buffer.active;
    const needle = q.toLowerCase();
    const hits = [];
    for (let row = 0; row < b.length; row += 1) {
      const line = b.getLine(row)?.translateToString(true).toLowerCase() ?? "";
      let col = line.indexOf(needle);
      while (col >= 0) {
        hits.push({ row, col });
        col = line.indexOf(needle, col + 1);
      }
    }
    return hits;
  };

  /**
   * Find in the scrollback. xterm ships a search addon; this repo vendors its files rather than
   * taking packages, and the whole of what is needed here is an indexOf over the buffer plus
   * `select` and `scrollToLine`, which it already has.
   */
  const findBar = (p) => {
    if (p.findBar) return p.findBar.querySelector("input").focus();
    const count = el("span", { class: "n" }, "");
    let hits = [];
    let at = -1;
    const show = (i) => {
      if (!hits.length) return;
      at = (i + hits.length) % hits.length;
      const h = hits[at];
      p.stickTerm.term.select(h.col, h.row, p.findBar.querySelector("input").value.length);
      p.stickTerm.term.scrollToLine(Math.max(0, h.row - 3));
      count.textContent = `${at + 1} of ${hits.length}`;
    };
    const input = el("input", { type: "search", placeholder: "find in this terminal", "aria-label": "find in this terminal" });
    input.addEventListener("input", () => {
      hits = findAll(p.stickTerm.term, input.value);
      count.textContent = hits.length ? `${hits.length} found` : input.value ? "nothing" : "";
      if (hits.length) show(hits.length - 1); // the newest match, because the newest output is why you looked
    });
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); show(at + (e.shiftKey ? -1 : 1)); }
      if (e.key === "Escape") { e.preventDefault(); closeFind(p); }
    });
    const bar = el("div", { class: "cc-find" }, input, count,
      el("button", { type: "button", class: "ghost", title: "previous match", onclick: () => show(at - 1) }, "prev"),
      el("button", { type: "button", class: "ghost", title: "next match", onclick: () => show(at + 1) }, "next"),
      el("button", { type: "button", class: "ghost icon-btn", "aria-label": "close find", onclick: () => closeFind(p) }, icon("close")));
    p.findBar = bar;
    p.body.insertBefore(bar, p.body.firstChild);
    input.focus();
    refitAll();
  };

  const closeFind = (p) => {
    p.findBar?.remove();
    p.findBar = null;
    p.stickTerm?.term.clearSelection();
    p.stickTerm?.term.focus();
    refitAll();
  };

  /**
   * The bindings a terminal is expected to have. Cmd+C copies a selection and otherwise falls
   * through, so Ctrl+C still interrupts; Cmd+V pastes through the pty rather than the page, so
   * the shell sees it as typing; Cmd+F finds. Everything else is the session's to handle.
   */
  const bindKeys = (p, term, id) => {
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const mod = e.metaKey || (e.ctrlKey && e.shiftKey);
      if (!mod) return true;
      const key = e.key.toLowerCase();
      if (key === "c" && term.hasSelection()) {
        navigator.clipboard?.writeText(term.getSelection()).catch(clipboardDenied);
        return false;
      }
      if (key === "v") {
        navigator.clipboard?.readText().then((t) => t && sendInput(id, t)).catch(clipboardDenied);
        return false;
      }
      if (key === "f") {
        findBar(p);
        return false;
      }
      return true;
    });
  };

  /**
   * The terminal, inside the pane the session already occupies. This is what the dock used to
   * be: a pane over live content was the confusing part, so it lives where the session is.
   */
  /**
   * A terminal needs room to be a terminal. Claude Code lays its permission box out for the size
   * it has been given, and in a 14-row pane it simply does not draw it: the question was not
   * merely off-screen, it was absent from the buffer. So taking the stick claims enough height
   * for the session's own UI to exist, and gives it back on the way out.
   */
  const STICK_MIN = 560;

  const takeTheStick = async (p) => {
    if (p.stickPane) return;
    const session = p.session;
    if (p.inline) {
      const was = p.node.getBoundingClientRect().height;
      if (was < STICK_MIN) {
        p.grewFrom = was;
        p.node.style.height = `${STICK_MIN}px`;
      }
    }
    const pane = el("div", { class: "cc-stick" });
    const host = el("div", { class: "term" });
    pane.append(host);
    p.body.replaceChildren(pane);
    p.stickPane = pane;
    paintHead(p);
    try {
      const info = session.terminalId
        ? (await api("/api/terminals")).find((t) => t.id === session.terminalId)
        : (p.stick ??= await createTerminal(dockFor(session)));
      if (!info) throw new Error("that terminal is gone");
      const look = termLook();
      const term = new window.Terminal(look);
      const fit = new window.FitAddon.FitAddon();
      term.loadAddon(fit);
      term.open(host);
      fit.fit();
      const src = new EventSource(`/api/terminals/${info.id}/stream`);
      // Decoded as a stream, because a multi-byte character can land across two chunks.
      const decoder = new TextDecoder();
      const table = skinTable(look.theme);
      src.onmessage = (e) => {
        const chunk = decoder.decode(Uint8Array.from(atob(e.data), (c) => c.charCodeAt(0)), { stream: true });
        // The notification is the fast path, scanned across a rolling tail because a sequence can
        // land split over two frames, which is exactly how this failed the first time. It is only
        // ever an accelerator: the registry saying the session is waiting is the real trigger.
        const scan = (p.tail ?? "") + chunk;
        p.tail = scan.slice(-256);
        WANTS_PERMISSION.lastIndex = 0;
        for (const m of scan.matchAll(WANTS_PERMISSION)) if (/permission/i.test(m[1])) p.asking = true;
        term.write(reskin(chunk, table), () => {
          // Read the grid only once xterm has finished applying this chunk to it.
          if (!p.promptCard) catchPrompt(p);
          else if (!readPrompt(term)) clearPrompt(p);
        });
      };
      src.addEventListener("exit", () => { term.write("\r\n\x1b[2m[process exited]\x1b[0m\r\n"); src.close(); });
      term.onData((d) => fetch(`/api/terminals/${info.id}/input`, { method: "POST", body: d, keepalive: true }).catch(() => {}));
      term.onResize(() => syncPty(p));
      acceptDrops(host, (paths) => sendInput(info.id, `${paths.join(" ")} `));
      bindKeys(p, term, info.id);
      p.stickTerm = { term, fit, src, id: info.id, sent: null };
      syncPty(p); // the pty was opened at a default size; it is this pane's size that counts
      catchPrompt(p); // it may already have been asking before this pane existed
      term.focus();
    } catch (err) {
      pane.append(el("p", { class: "muted small" }, err.message));
    }
  };

  const dropTheStick = (p) => {
    if (!p.stickPane) return;
    closeFind(p);
    if (p.grewFrom) {
      p.node.style.height = `${p.grewFrom}px`;
      p.grewFrom = null;
    }
    p.stickTerm?.src.close();
    p.stickTerm?.term.dispose();
    p.stickPane.remove();
    p.stickPane = null;
    p.stickTerm = null;
    p.body.replaceChildren(p.scroller, p.composer);
    paintHead(p);
  };

  /**
   * xterm measures its own box, so every visible terminal is refit and its pty resized whenever
   * the layout moves: a pane opening beside it, one closing, the columns changing. Inside a
   * requestAnimationFrame, or the new geometry has not landed yet and it fits to the old one.
   */
  let refitSoon = null;
  const refitAll = () => {
    // One gesture can move the layout twice: closing a pane narrows the page, and losing the
    // scrollbar it needed widens it again a beat later. Fitting to each posts the pty two
    // resizes and a full-screen TUI repaints on both, so wait for it to settle and fit once.
    if (refitSoon) window.clearTimeout(refitSoon);
    refitSoon = window.setTimeout(() => {
      refitSoon = null;
      doRefit();
    }, 90);
  };

  const doRefit = () => {
    window.requestAnimationFrame(() => {
      for (const p of panes.values()) {
        if (!p.stickTerm || !p.node.isConnected) continue;
        try {
          // Compare against what the *pty* was last told, never against xterm's own size. Those
          // are two different numbers and they drift: a resize is only posted from `onResize`,
          // which fires when a fit changes xterm, so a post that fails leaves the pty on its old
          // width with xterm already "correct" and nothing willing to fit again. The program then
          // wraps to a width the renderer does not have and overwrites its own lines.
          const want = p.stickTerm.fit.proposeDimensions();
          const sent = p.stickTerm.sent;
          if (want && (!sent || want.cols !== sent.cols || want.rows !== sent.rows)) p.stickTerm.fit.fit();
          syncPty(p);
        } catch {
          /* a pane mid-teardown has no box to measure */
        }
      }
    });
  };

  /** Heights are a per-viewer convenience, so they live in this browser rather than the URL. */
  const HEIGHTS = "mv.paneHeights";
  const readHeights = () => {
    try {
      return JSON.parse(localStorage.getItem(HEIGHTS) ?? "{}");
    } catch {
      return {}; // private window, blocked storage: the default height is a fine answer
    }
  };
  const rememberHeight = (key, px) => {
    try {
      localStorage.setItem(HEIGHTS, JSON.stringify({ ...readHeights(), [key]: Math.round(px) }));
    } catch {
      /* nothing to remember it with */
    }
  };

  const MIN_PANE = 180;

  /**
   * Drag the bottom edge to size a pane. A drawn bar rather than CSS `resize`, which brings the
   * browser's own grip and does not persist. The terminal inside refits as the edge moves, so it
   * follows the drag rather than snapping once it is let go.
   */
  const resizeHandle = (p) => {
    // A separator that takes focus is a control, so it says its value: the pane's height in pixels.
    const bar = el("div", { class: "cc-pane-grip", role: "separator", "aria-label": "drag to resize this session", "aria-orientation": "horizontal", tabindex: "0", "aria-valuemin": String(MIN_PANE), "aria-valuemax": "4000", "aria-valuenow": String(MIN_PANE) });
    const tell = (h) => bar.setAttribute("aria-valuenow", String(Math.round(h)));
    requestAnimationFrame(() => tell(p.node.getBoundingClientRect().height || MIN_PANE));
    bar.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      bar.setPointerCapture(e.pointerId);
      const startY = e.clientY;
      const startH = p.node.getBoundingClientRect().height;
      const move = (ev) => {
        const h = Math.max(MIN_PANE, startH + (ev.clientY - startY));
        p.node.style.height = `${h}px`;
        tell(h);
        refitAll();
      };
      const up = (ev) => {
        bar.releasePointerCapture(ev.pointerId);
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        rememberHeight(p.key, p.node.getBoundingClientRect().height);
        refitAll();
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
    });
    // The keyboard gets the same control, because a drag is unreachable without a pointer.
    bar.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowDown" ? 40 : e.key === "ArrowUp" ? -40 : 0;
      if (!step) return;
      e.preventDefault();
      const h = Math.max(MIN_PANE, p.node.getBoundingClientRect().height + step);
      p.node.style.height = `${h}px`;
      tell(h);
      rememberHeight(p.key, h);
      refitAll();
    });
    return bar;
  };

  /**
   * Tell the pty the size the renderer is actually using, and remember having done so. The only
   * thing that keeps the two in agreement, since a dropped resize used to go unnoticed.
   */
  const syncPty = (p) => {
    const st = p.stickTerm;
    if (!st?.term.cols) return;
    const { cols, rows } = st.term;
    if (st.sent && st.sent.cols === cols && st.sent.rows === rows) return;
    st.sent = { cols, rows };
    post(`/api/terminals/${st.id}/resize`, { cols, rows }).catch(() => {
      // Forget it, so the next paint tries again rather than trusting a size that never landed.
      if (p.stickTerm === st) st.sent = null;
    });
  };

  /** Build a pane for a session. `inline` panes live in a strip; the other kind is full screen. */
  const makePane = (session, { inline }) => {
    const head = el("div", { class: "cc-full-head" });
    const list = el("div", { class: "cc-conv" });
    // A scrolled conversation is reachable from the keyboard: it takes focus and the arrows scroll it.
    const scroller = el("div", { class: "cc-full-body", tabindex: "0", "aria-label": "the conversation" }, list);
    const composer = el("div", { class: "cc-composer" });
    const body = el("div", { class: "cc-pane-body" }, scroller, composer);
    // Full screen covers the page and locks its scroll, so it is a modal dialog; inline it is one pane among others.
    const node = el("section", { class: `cc-pane${inline ? " inline" : " cc-full"}`, role: inline ? "group" : "dialog", ...(inline ? {} : { "aria-modal": "true" }), "aria-label": session.title }, head, body);
    const p = { key: session.key, session, inline, head, list, scroller, composer, body, node, offset: 0, events: [], first: true };
    if (inline) {
      const saved = readHeights()[p.key];
      if (saved) node.style.height = `${Math.max(MIN_PANE, saved)}px`;
      node.append(resizeHandle(p));
    }
    panes.set(p.key, p);
    paintHead(p);
    if (session.isShell) {
      // There is no conversation behind a shell. The terminal is the whole of it.
      takeTheStick(p);
      return p;
    }
    paintComposer(p);
    list.append(el("p", { class: "muted cc-empty" }, "reading the transcript…"));
    openTranscriptStream(p);
    return p;
  };

  const destroyPane = (p) => {
    p.dead = true;
    window.clearInterval(p.ticker);
    p.stream?.close();
    window.clearInterval(p.timer);
    p.stickTerm?.src.close();
    p.stickTerm?.term.dispose();
    // A terminal this pane opened for itself is detached, never ended: the session runs on.
    if (p.stick) fetch(`/api/terminals/${p.stick.id}`, { method: "DELETE" }).catch(() => {});
    p.node.remove();
    panes.delete(p.key);
  };

  /* ---------- expanded strips: several sessions at once, in their own rack ---------- */

  /** Which strips are expanded, in the URL beside `formation`, so a layout survives a reload. */
  const bare = new URLSearchParams(location.search).get("bare") === "1";
  const readOpen = () => new Set((new URLSearchParams(location.search).get("open") ?? "").split(",").filter(Boolean));
  let opened = readOpen();

  const writeOpen = () => {
    const u = new URL(location.href);
    if (opened.size) u.searchParams.set("open", [...opened].join(","));
    else u.searchParams.delete("open");
    history.replaceState({}, "", u);
  };

  const expand = (key) => { opened.add(key); writeOpen(); paint(); };
  const collapse = (key) => {
    opened.delete(key);
    writeOpen();
    const p = panes.get(key);
    if (p?.inline) destroyPane(p);
    paint();
  };
  const toggleOpen = (key) => (opened.has(key) ? collapse(key) : expand(key));

  /* ---------- full screen ---------- */

  const openFull = (session, opts = {}) => {
    closeFull();
    full = makePane(session, { inline: false });
    opener = document.activeElement;
    openerKey = opener?.closest?.(".strip")?.dataset.key ?? null;
    document.body.append(full.node);
    // A modal takes the focus: its dismiss, top right, so Tab starts inside it and Escape is one key away.
    requestAnimationFrame(() => full?.node.querySelector(".dismiss")?.focus());
    document.body.classList.add("cc-full-open");
    history.pushState({ ccFull: session.key }, "", location.href);
    if (opts.stick) takeTheStick(full);
  };

  let opener = null;
  let openerKey = null;
  /** Closing plays the exit before the pane goes, and gives the focus back to the strip that opened it. */
  const closeFull = () => {
    if (!full) return;
    const leaving = full;
    full = null;
    document.body.classList.remove("cc-full-open");
    leave(leaving.node, () => destroyPane(leaving));
    // A repaint may have rebuilt the strip that opened it, so it is found again by its key.
    const strip = opener?.isConnected ? opener : openerKey && root.querySelector(`.strip[data-key="${CSS.escape(openerKey)}"] .strip-name`);
    strip?.focus();
    opener = null;
  };

  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && full) { closeFull(); history.back(); } });
  window.addEventListener("popstate", () => closeFull());

  /* ---------- data ---------- */

  let firstLoad = true;
  let sessionsFailed = null;
  /** A link to one session (`?session=<strip key>`, from an entity's breakdown) opens it, once: a reload is the workspace again. */
  const openLinked = () => {
    const u = new URL(location.href);
    const key = u.searchParams.get("session");
    if (!key) return;
    u.searchParams.delete("session");
    history.replaceState({}, "", u);
    const s = model.sessions.find((x) => x.key === key);
    if (s) openFull(s);
    else toast("That session has ended or moved; its strip is no longer here.");
  };

  const load = async () => {
    // Rebuilding every session record takes over a second; the jet flies while it does.
    const stop = firstLoad ? loading?.() : null;
    try {
      // The session list failing is not the missions failing: a mission's question is still
      // answerable while the registry cannot be read, so the page draws what it has and says what it has not.
      let sessions;
      [sessions, formations, missions, brainstorms] = await Promise.all([
        api("/api/sessions/all").catch((err) => ({ failed: err })),
        api(`/api/formations?project=${encodeURIComponent(ctx.projectId)}`).catch(() => []),
        // The workspace's missions carry what each asks, its status word and its merged diff.
        api(`/api/workspace?project=${encodeURIComponent(ctx.projectId)}`).then((w) => w.missions ?? []).catch(() => []),
        api(`/api/brainstorms?project=${encodeURIComponent(ctx.projectId)}`).catch(() => []),
      ]);
      sessionsFailed = sessions.failed ?? null;
      // A list that has never been read is drawn empty; one read before is not wiped, only flagged.
      if (!sessionsFailed) all = sessions;
      else all ??= { projects: [], names: {}, interactive: [], background: [], shells: [], records: [] };
      paint();
      if (firstLoad) openLinked();
    } catch (err) {
      // A paint that throws says so where the racks would be, rather than leaving "reading sessions" up for good.
      root.replaceChildren(el("div", { class: "cc-trouble", role: "alert" }, el("p", {}, `The workspace could not be drawn: ${err.message}`), el("button", { type: "button", onclick: () => load() }, "try again")));
      console.error(err);
    } finally {
      firstLoad = false;
      stop?.();
    }
  };
  // The first read takes a second or more; the rack's own shape stands in for it.
  root.replaceChildren(el("p", { class: "muted cc-empty", role: "status" }, "reading sessions…"), el("div", { class: "cc-skeleton", "aria-hidden": "true" }, el("i"), el("i"), el("i")));
  load();
  // A repaint rebuilds every strip, so it waits while a field on the page is being typed in: a note half-written under a question is not wiped by the clock.
  const typing = () => root.contains(document.activeElement) && document.activeElement.matches("input, textarea");
  timer = window.setInterval(() => { if (document.visibilityState === "visible" && !editing && !typing()) load(); }, 10_000);
  return { refresh: load, stop: () => { window.clearInterval(timer); closeFull(); } };
};
