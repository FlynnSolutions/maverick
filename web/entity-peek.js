// References to work as chips: a `#71`, a GitHub link, a backticked branch or worktree, a bold
// checklist title. Hover or focus shows a card (who is on it now, the last activity, the
// estimate); a press opens the breakdown (gh and git, and every session that touched it).
//
// A page opts in with `enablePeek()`; markdown.js then hands every block it renders here. The
// server decides what is real: until it answers, a candidate is plain text, and one it does not
// know stays plain text. Code blocks are never touched.

import { GITHUB, NUMBER, ghKey, itemKey, tokenKey } from "./entity-refs.js";
import { usePeek } from "./markdown.js";
import { openModal } from "./modal.js";
import { about, age } from "./time-words.js";
import { leave } from "./toast.js";

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
};

const api = async (path, init) => {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  return body;
};

/** replaceChildren writes a null as the word "null"; el() drops it, and so does this. */
const fill = (host, ...nodes) => host.replaceChildren(...nodes.filter((n) => n !== null && n !== undefined && n !== false));

const ago = (iso) => age(Date.parse(iso));

const KIND = { pr: "pull request", issue: "issue", branch: "branch", worktree: "worktree", item: "checklist item" };
const FRESH_MS = 60_000;

/* ---------- resolving: one request per render, cached per project ---------- */

const resolved = new Map(); // `${project}\0${candidate}` → { at, hit: {key, kind} | null }
const waiting = new Map(); // project → { keys: Set, done: Promise }

const resolveAll = (project, keys) => {
  const now = Date.now();
  const missing = keys.filter((k) => !(now - (resolved.get(`${project}\0${k}`)?.at ?? 0) < FRESH_MS));
  if (!missing.length) return null;
  let batch = waiting.get(project);
  if (!batch) {
    batch = { keys: new Set() };
    batch.done = Promise.resolve().then(async () => {
      waiting.delete(project);
      const asked = [...batch.keys];
      const hits = await api("/api/entity/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project, refs: asked }) });
      const at = Date.now();
      for (const k of asked) resolved.set(`${project}\0${k}`, { at, hit: hits[k] ?? null });
    });
    waiting.set(project, batch);
  }
  for (const k of missing) batch.keys.add(k);
  return batch.done;
};

/* ---------- finding candidates in rendered markdown ---------- */

const SKIP = "pre, code, a, button, .peek, input, textarea";

const candidates = (root) => {
  const found = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (const m of n.data.matchAll(NUMBER)) {
      const start = m.index + m[1].length;
      found.push({ text: n, start, end: start + m[0].length - m[1].length, key: ghKey(m[2]) });
    }
  }
  for (const a of root.querySelectorAll("a[href]")) {
    if (a.closest("pre, .peek")) continue;
    const m = [...a.href.matchAll(GITHUB)][0];
    if (m && m.index === 0) found.push({ node: a, key: ghKey(m[2], m[1]) });
  }
  for (const code of root.querySelectorAll("code")) {
    if (code.closest("pre, a, .peek")) continue;
    const key = tokenKey(code.textContent);
    if (key) found.push({ node: code, key });
  }
  for (const strong of root.querySelectorAll("strong")) {
    if (strong.closest("pre, a, .peek")) continue;
    found.push({ node: strong, key: itemKey(strong.textContent) });
  }
  return found;
};

const upgrade = (project, { node, text, start, end, key }) => {
  const hit = resolved.get(`${project}\0${key}`)?.hit;
  const from = node ?? text;
  // One chip never holds another: a bold title that is an item keeps its `#71` as text.
  if (!hit || !from.parentNode || from.parentElement?.closest(".peek") || node?.querySelector(".peek")) return;
  const attrs = { "data-project": project, "data-key": hit.key, "data-kind": hit.kind, "aria-haspopup": "dialog" };
  if (node?.tagName === "A") {
    // The link keeps its href, so a modified click still goes to GitHub; a plain press peeks.
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.title = "Shows where it stands. Hold ⌘ or Ctrl to open it on GitHub.";
    node.classList.add("peek");
    return;
  }
  const inside = node ?? text.splitText(start);
  if (!node) inside.splitText(end - start);
  const chip = el("span", { class: "peek", role: "button", tabindex: "0", ...attrs, "aria-label": `${inside.textContent}, ${KIND[hit.kind]}: show where it stands` });
  inside.replaceWith(chip);
  chip.append(inside);
};

/** Turn every reference under `root` that names real work in `project` into a chip. What is already known is a chip before the block is shown, so a chat that redraws never flickers. */
export const peekify = (root, project) => {
  const found = candidates(root);
  // Several matches in one text node split it; the last first keeps the earlier offsets true.
  const paint = (cs) => { for (const c of cs.reverse()) upgrade(project, c); };
  const asking = resolveAll(project, [...new Set(found.map((c) => c.key))]);
  paint(found);
  asking?.then(() => paint(candidates(root))).catch((err) => console.error("peek: resolving references failed:", err.message));
};

/* ---------- the card ---------- */

const cards = new Map(); // `${project}\0${key}` → { at, value: Promise }
const fetchPeek = (project, key, full = false) => {
  const id = `${project}\0${key}${full ? "\0full" : ""}`;
  const hit = cards.get(id);
  if (hit && Date.now() - hit.at < (full ? FRESH_MS : 15_000)) return hit.value;
  const value = api(`/api/entity?project=${encodeURIComponent(project)}&ref=${encodeURIComponent(key)}${full ? "&full=1" : ""}`);
  cards.set(id, { at: Date.now(), value });
  value.catch(() => cards.delete(id));
  return value;
};

const estimateLine = (e) => {
  if (!e) return el("p", { class: "peek-est none" }, "No estimate: no mission plan covers it.");
  if (e.tasksLeft === 0) {
    const on = e.task ? `${e.mission.name} · ${e.task.title}` : e.mission.name;
    return el("p", { class: "peek-est" }, "No agent work left on ", el("b", {}, on), ` (${(e.task ?? e.mission).status.replace(/-/g, " ")}).`);
  }
  return el("p", { class: "peek-est" }, el("b", { class: "num" }, about(e.minutes)), ` of agent work left: ${e.tasksLeft} ${e.tasksLeft === 1 ? "task" : "tasks"} of `, el("b", {}, e.task ? `${e.mission.name} · ${e.task.title}` : e.mission.name), ".");
};

const nowList = (now, limit) => {
  if (!now.length) return el("p", { class: "peek-now none" }, "Nobody is on it right now.");
  const shown = limit ? now.slice(0, limit) : now;
  return el("ul", { class: "peek-now" }, ...shown.map((o) => el("li", {},
    el("span", { class: "peek-dot", "aria-hidden": "true" }),
    el("span", { class: "peek-who" }, o.href ? el("a", { href: o.href }, o.who) : o.who, o.status ? el("span", { class: "peek-status" }, ` · ${o.status}`) : null),
    o.what ? el("span", { class: "peek-what" }, o.what) : null)),
    limit && now.length > limit ? el("li", { class: "peek-more" }, `and ${now.length - limit} more`) : null);
};

const head = (p) => [
  el("p", { class: "peek-kind" }, KIND[p.kind], p.repo && p.repo !== "root" ? ` · ${p.repo}` : ""),
  el("p", { class: "peek-title" }, p.title),
  el("p", { class: "peek-state" }, p.state),
];

const cardBody = (p) => [
  ...head(p),
  el("p", { class: "peek-label" }, "On it now"),
  nowList(p.now, 3),
  p.last ? el("p", { class: "peek-last" }, `Last: ${p.last.who} · ${ago(p.last.at)}`) : el("p", { class: "peek-last none" }, p.indexing ? "Still reading transcripts." : "No session has touched it."),
  estimateLine(p.estimate),
  el("p", { class: "peek-foot" }, `${p.sessions} ${p.sessions === 1 ? "session" : "sessions"} · press for the breakdown`),
];

let card = null;
let cardFor = null;
let showTimer = 0;
let hideTimer = 0;

const place = (box, anchor) => {
  const r = anchor.getBoundingClientRect();
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  const below = r.bottom + 6;
  const top = below + h > window.innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below;
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
};

const hideCard = () => {
  window.clearTimeout(showTimer);
  if (!card) return;
  cardFor?.removeAttribute("aria-describedby");
  leave(card);
  card = null;
  cardFor = null;
};

const showCard = async (chip) => {
  if (cardFor === chip) return;
  hideCard();
  const { project, key } = chip.dataset;
  // The card is its own landmark, so a page whose content all sits in landmarks keeps it that way.
  const tip = el("div", { role: "tooltip", id: "peek-card", class: "peek-tip" }, el("p", { class: "peek-label" }, "Reading…"));
  card = el("aside", { class: "peek-card", "aria-label": "Where it stands" }, tip);
  cardFor = chip;
  chip.setAttribute("aria-describedby", "peek-card");
  card.addEventListener("pointerenter", () => window.clearTimeout(hideTimer));
  card.addEventListener("pointerleave", () => { hideTimer = window.setTimeout(hideCard, 150); });
  document.body.append(card);
  place(card, chip);
  const mine = card;
  try {
    const p = await fetchPeek(project, key);
    if (card !== mine) return;
    fill(tip, ...cardBody(p));
  } catch (err) {
    if (card !== mine) return;
    fill(tip, el("p", { class: "peek-error" }, `Could not read it: ${err.message}`));
  }
  place(mine, chip);
};

/* ---------- the breakdown ---------- */

const section = (title, ...body) => el("section", { class: "peek-sec" }, el("h3", {}, title), ...body);
const facts = (rows) => el("dl", { class: "peek-facts" }, ...rows.filter(Boolean).flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));

const detailOf = (p) => {
  const d = p.detail ?? {};
  if (d.pr) {
    const pr = d.pr;
    const checks = pr.checks.passed + pr.checks.failed + pr.checks.pending;
    return facts([
      ["checks", checks ? `${pr.checks.passed} passed · ${pr.checks.failed} failed · ${pr.checks.pending} running` : "none"],
      pr.failing.length ? ["failing", pr.failing.join(", ")] : null,
      ["review", (pr.reviewDecision || "none").toLowerCase().replace(/_/g, " ")],
      ["mergeable", (pr.mergeable || "unknown").toLowerCase()],
      ["change", `+${pr.additions} −${pr.deletions} in ${pr.changedFiles} ${pr.changedFiles === 1 ? "file" : "files"}`],
      ["branches", `${pr.headRefName} → ${pr.baseRefName}`],
      ["author", pr.author?.login ?? ""],
      ["updated", ago(pr.updatedAt)],
    ]);
  }
  if (d.issue) {
    const i = d.issue;
    return facts([
      ["author", i.author?.login ?? ""],
      ["assigned", i.assignees.map((a) => a.login).join(", ") || "nobody"],
      i.labels.length ? ["labels", i.labels.map((l) => l.name).join(", ")] : null,
      ["updated", ago(i.updatedAt)],
    ]);
  }
  if (d.item) {
    const i = d.item;
    return el("div", {}, facts([
      ["where", `${i.tracker ?? "tracker"} · ${i.column.replace(/^[^\p{L}]+/u, "")}`],
      ...Object.entries(i.fields).map(([k, v]) => [k, v]),
    ]), i.description ? el("p", { class: "peek-desc" }, i.description) : null);
  }
  if (d.branch) {
    return facts([
      d.worktree ? ["worktree", d.worktree] : null,
      ["against", d.base],
      ["moved", `${d.ahead} ahead · ${d.behind} behind`],
      d.diffStat ? ["change", d.diffStat] : null,
      d.lastCommit?.sha ? ["last commit", `${d.lastCommit.sha} ${d.lastCommit.subject} · ${ago(d.lastCommit.at)}`] : null,
    ]);
  }
  if (d.worktree) return facts([["worktree", d.worktree], ["branch", "detached"]]);
  return el("p", { class: "peek-none" }, "Nothing more could be read.");
};

const basisLine = (e) => {
  if (!e || e.tasksLeft === 0) return null;
  return el("p", { class: "peek-basis" }, e.basis.measured
    ? `The longest chain of what is left, at ${e.basis.minutesPerTask} min a task measured over ${e.basis.tasks} finished tasks, ${Math.round(e.basis.retryRate * 100)}% of them sent back once. Agent time; your walks are not in it.`
    : `No finished tasks to measure yet, so ${e.basis.linkMinutes} min a step, a default.`);
};

const historyList = (rows) => {
  if (!rows.length) return el("p", { class: "peek-none" }, "No session has touched it yet.");
  return el("ol", { class: "peek-history" }, ...rows.map((r) => el("li", {},
    el("span", { class: "peek-h-title" }, r.href ? el("a", { href: r.href }, r.title) : r.title),
    el("span", { class: "peek-h-meta" }, `${r.worked ? "worked on it" : "named it"} · ${ago(r.last)}${r.first !== r.last ? `, first ${ago(r.first)}` : ""}`),
    r.resume ? el("code", { class: "peek-h-resume" }, r.resume) : null)));
};

const fullBody = (p) => [
  section("On it now", nowList(p.now)),
  section("Estimate", estimateLine(p.estimate), basisLine(p.estimate)),
  section("Where it stands", detailOf(p)),
  section(`History · ${p.history.length} ${p.history.length === 1 ? "session" : "sessions"}`, p.indexing ? el("p", { class: "peek-none" }, "Still reading transcripts; the history may be short.") : null, historyList(p.history)),
  p.errors.length ? section("Could not read", el("ul", { class: "peek-errors" }, ...p.errors.map((e) => el("li", {}, e)))) : null,
];

const openBreakdown = (chip) => {
  hideCard();
  const { project, key } = chip.dataset;
  const shut = el("button", { type: "button", class: "ghost peek-close", onclick: () => close() }, "close");
  const top = el("header", { class: "peek-top" }, el("div", { class: "peek-heading", id: "peek-heading" }, el("p", { class: "peek-label" }, "Reading…")), shut);
  const body = el("div", { class: "peek-body" }, el("p", { class: "peek-none" }, "Reading gh, git and the session history…"));
  const box = el("div", { class: "ask peek-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "peek-heading" }, top, body);
  const close = openModal(box, { focus: shut, dismiss: () => close() });
  // The card's facts first, if they are in, so the box is never empty while gh answers.
  const show = (p, full) => {
    if (!box.isConnected) return;
    fill(top.firstChild, ...head(p), p.url ? el("a", { class: "peek-gh", href: p.url, target: "_blank", rel: "noopener" }, "open on GitHub") : null);
    if (full) fill(body, ...fullBody(p));
  };
  fetchPeek(project, key).then((p) => show(p, false), () => undefined);
  fetchPeek(project, key, true).then((p) => show(p, true), (err) => {
    if (box.isConnected) fill(body, el("p", { class: "peek-error" }, `Could not read it: ${err.message}`));
  });
};

/* ---------- wiring, once per page ---------- */

let wired = false;
const wire = () => {
  if (wired) return;
  wired = true;
  const chipOf = (e) => e.target.closest?.(".peek[data-key]");
  document.addEventListener("pointerover", (e) => {
    const chip = chipOf(e);
    // A chat that redraws takes the chip from under its card, and no pointerout ever comes.
    if (card && !cardFor.isConnected && !card.contains(e.target)) hideCard();
    if (!chip || e.pointerType === "touch") return;
    window.clearTimeout(hideTimer);
    window.clearTimeout(showTimer);
    showTimer = window.setTimeout(() => showCard(chip), 250);
  });
  document.addEventListener("pointerout", (e) => {
    const chip = chipOf(e);
    if (!chip || chip.contains(e.relatedTarget)) return;
    window.clearTimeout(showTimer);
    hideTimer = window.setTimeout(hideCard, 150);
  });
  document.addEventListener("focusin", (e) => { const chip = chipOf(e); if (chip && chip.matches(":focus-visible")) showCard(chip); });
  document.addEventListener("focusout", (e) => { if (chipOf(e)) hideCard(); });
  document.addEventListener("click", (e) => {
    const chip = chipOf(e);
    if (!chip || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    openBreakdown(chip);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && card) { hideCard(); return; }
    const chip = chipOf(e);
    if (!chip || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    openBreakdown(chip);
  });
  // The card follows its chip while the chip is on screen, and goes when it is not.
  window.addEventListener("scroll", () => {
    if (!card) return;
    const r = cardFor.getBoundingClientRect();
    if (!cardFor.isConnected || r.bottom < 0 || r.top > window.innerHeight) hideCard();
    else place(card, cardFor);
  }, { passive: true, capture: true });
};

/** Chips on this page: everything markdown.js renders with a project from here on. */
export const enablePeek = () => {
  wire();
  usePeek(peekify);
};
