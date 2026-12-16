---
device: true
format: checklist
---
# 🛠️ Maverick — Checklist

> **Maverick's own work tracker**, in the shape Maverick parses: `## 🔥 Priority`,
> `## 🚧 In Progress`, `## 📋 Backlog`, `## ✅ Recently shipped, pending release`. `###` headings
> under Priority are releases. This is the canonical list; items commit to `hq/PUNCHLIST.md` get
> pulled *up* there, never duplicated. The repo rules are [`RULEBOOK.md`](../RULEBOOK.md).
>
> **Source tags:** `[ENG]` engineering / feature · `[DEBT]` tech debt · `[OSS]` open-source
> readiness · `[DOC]` docs and standards.

---

## 🔥 Priority

- [ ] `[ENG]` `[L]` **Entity peek: hover or click a PR, branch, worktree, issue or item for where it stands**
  - created: 2026-11-30
  - source: Cory, 2026-11-30
  - kind: feature
  - plan: deliverables/plans/entity-peek-2026-11-30.md
  Chips in the session chat view and on the mission page. Hover shows a card, click opens a
  modal: who is on it now, the history across sessions, and an estimate when a plan covers it.
  History is cached in `~/.claude/session-console/entities.json` (Cory's call, 2026-11-30).

- [ ] `[ENG]` `[S]` **An empty Send in the session pane says why it did nothing**
  - created: 2026-12-15
  - source: ui-check on the entity peek, 2026-12-15
  - kind: fix
  Pressing Send with an empty box changes nothing on the page (PU-4). It should say the box is
  empty, or be disabled until something is typed. Found on the session chat pane; not part of the
  entity peek change.

- [ ] `[DEBT]` `[S]` **Record which mission and role spawned every agent, so the command center stops reading it off titles**
  - created: 2026-11-04
  - source: /simplify on the command center pass
  - kind: chore
  Only Wingmen get a session record with `mission`. RIO, walkthrough, summary and resolve agents do
  not, so `missionOf`, `spawned`, `SPAWN_PROMPT` and `listedName` in `web/command.js` read titles and
  prompts. Write `{mission, role, task, title}` at the spawn (`spawnBackgroundAgent`), and persist the
  agents at a prompt on the mission instead of matching `trouble` in `statusWord`. Older sessions
  have no record, so the fallback stays for them.

- [ ] `[ENG]` `[M]` **The Board at real scale: long lanes fold or page, as the Archive did for the command center**
  - created: 2026-11-04
  - source: Cory, 2026-11-04 (command center UI pass)
  - kind: feature
  The heaviest real project's Board is about 42,000px tall with 311 backlog cards, and the real-data audit stops at
  its 150-Tab focus cap, holding the app grade at C. Handoff: `deliverables/plans/board-scale-handoff-2026-11-04.md`.

### Open source, for real

- [ ] `[OSS]` `[S]` **Clear agent-readiness Level 2 on Maverick itself**
  - created: 2026-09-16
  - source: Cory, 2026-09-16 (competitive research session)
  - kind: chore
  Baseline on 2026-09-16 was **Level 1, 3%**, the worst repo measured on this machine. Eight
  criteria short of Level 2. The cheap ones first: a linter and formatter config, `.editorconfig`,
  `.nvmrc`, a `test` script with at least one real test, `CONTRIBUTING.md`, `SECURITY.md`, a CI
  workflow that runs lint and test. Re-run `npx @kodus/agent-readiness . --ci --no-web` and put the
  number in the README. Maverick cannot ship a readiness score it fails.
  - status: on `feat/electron-shell` (2026-10-07): `.editorconfig`, `.nvmrc`, `lint`, CI, CONTRIBUTING, SECURITY; linter and formatter still open (M15)

- [ ] `[OSS]` `[S]` **The public repo reads like one**
  - created: 2026-09-16
  - source: Cory, 2026-09-16
  - kind: chore
  - plan: plans/the-public-repo-reads-like-one-2026-10-08.md
  `LICENSE` landed 2026-09-16. Still missing: `CONTRIBUTING.md`, `SECURITY.md`, issue and PR
  templates under `.github/`, a screenshot or GIF in the README, and a one-line description of who
  this is for. Do not post about it before this is done.
  - status: on `feat/electron-shell` (2026-10-07): all of it, pending the draft PR

### The level model

- [ ] `[ENG]` `[L]` **CAG, Strike Lead, Wingman: three levels of agent per project**
  - created: 2026-09-16
  - source: Cory, 2026-09-16
  - kind: feature
  The reframe, named 2026-09-16; the names settled the same day (decisions M9). **CAG (L1)**: one long-lived agent per project that holds
  the whole landscape, answers questions about it, and writes plan documents. Never builds a
  feature, never edits product code. It is the project's chat box. **Mission (L2), run by a
  Strike Lead**: a bounded multi-feature effort planned into milestones, dispatching and validating
  workers. **Wingman (L3)**: one item off the board, fresh context, a worktree, a diff, which is
  what Maverick spawns today. The levels are blast radius, not seniority.
  Open: where the CAG's tool boundary is enforced (allowed-tools list, not prompt) and where
  its plan documents are written.

- [~] `[ENG]` `[L]` **The Strike Lead: grow the audit from a validator into an orchestrator**
  - created: 2026-09-16
  - source: Cory, 2026-09-16, after reading Factory's Missions docs
  - kind: feature
  - status: built on `feat/rio`, not merged. `src/missions.ts`, `web/mission.*`, the first tests.
  - plan: docs/03-decisions.md M7 and M8
  Take from Factory's Missions, which are documented behaviour, not a format: a **clarifying
  interview** before any work (probe constraints, refuse to start on one prompt), a plan of
  **features grouped into milestones** that Cory blesses once, a **fresh worker session per
  feature** so no agent carries the whole project, **validation at every milestone** rather than
  inside the worker, and **human-style QA** driving the real UI (Playwright) instead of only unit
  tests. Parallelism stays narrow: within a feature and during validation. `src/audits.ts` and the
  audit-parent records are the seam this grows out of. Their published cost, median 12x the tokens
  of a normal session, is the reason the blessing gate is not optional.
  **The gap, named 2026-09-16:** what `audits.ts` does today is the *validator half only*, a verdict
  and findings on a session that already finished. The Strike Lead is the missing half in front of it: the
  interview, the milestone plan, the dispatch. Build that, then rename. Renaming first would be
  exactly the drift the positioning note warns about.
  **Built 2026-09-16 on `feat/rio`,** verified end to end against a fixture project with real
  agents: interview, gate, tracker write, dispatch into worktrees, a separate reviewer's verdict,
  the merge into `mission/<id>`, and the close that ticks the items. Left open: the CAG, a
  mission across more than one repo, and human-style QA driving the real UI (Playwright is a
  dependency, so it is a decision rather than a step).

- [ ] `[ENG]` `[L]` **Brainstorm, breakdown, plan: the phases before an item reaches the board**
  - created: 2026-10-06
  - source: Cory, 2026-10-06
  - kind: feature
  Three phases sit in front of the checklist today and only the last is formal. **Brainstorm**: one
  conversation, many ideas, no structure, written as one dated markdown doc per conversation at
  `deliverables/brainstorms/<date>-<topic>.md`. This is the CAG's first real job (decisions M5,
  M9), and the one level whose tool boundary is enforceable by the tool list: Read and Write under
  `deliverables/`, edit the tracker, no `Bash`. Session role `plan` already exists for the record.
  **Breakdown**: a step that reads one brainstorm doc and proposes items, each with a title, `kind`,
  `size`, and a call of *plan now* or *backlog*. On approval it writes them into the tracker with
  the insert-into-group path missions already use: planned items carry
  `plan: deliverables/plans/<slug>.md` and land in Priority; the rest land in Backlog under a `###`
  group named after the brainstorm. A feature that is mission-sized is handed to a Strike Lead
  interview rather than planned twice. **The rule**: Priority and In Progress require a `plan:`
  field that resolves to a real file; Backlog does not. *Planned* means the field is present and
  the file exists, not a `status:` word, because a path is verifiable and a word is a claim. The
  board shows an *unplanned* badge on any roadmap or in-progress item missing one, offers a
  *plan it* verb that opens a plan session, and the drawer refuses to spawn a Wingman on an
  unplanned item. Backlog stays free-form, organised by theme groups, which the parser already
  reads in any lane. This formalises what is already half there: the `plan` field, the *note
  only, not scoped* marker on six backlog items, and Realtime's `deliverables/plans/`. No new
  store; every artifact is markdown in the repo (M1).
  **Decided by Cory 2026-10-06:** one dated brainstorm file per conversation, not a rolling
  `IDEAS.md`, since a running file gets edited by agents and drifts; and *planned* is the
  presence of a resolving `plan:` field, not a new status value.
  **Built:** the rule and the CAG (brainstorm, plan) merged 2026-10-07 as #3, decisions M13.
  The breakdown built 2026-10-07 on `feat/breakdown`, decisions M16: a CAG terminal writes
  the proposal, the breakdown page is the gate, approve writes the board under a group named
  after the brainstorm and opens a Strike Lead per mission-sized item. Roadmap items land
  unplanned on purpose (M13 over the sketch's wording). Not yet: per-item edits at the gate.

### Readiness at the door

- [ ] `[ENG]` `[M]` **Score a project when it is imported, and offer to fix it**
  - created: 2026-09-16
  - source: Cory, 2026-09-16
  - kind: feature
  On import (Finder picker or pasted path), run `@kodus/agent-readiness` (MIT) and show the level,
  the percentage and the failing pillars on the project card. Then offer the remediation Maverick
  actually owns: run the `doc-standard` skill to scaffold and generate the docs, add the tracker
  file if it has none, install the drift gate. The score is not decoration; it is the gate on what
  Maverick will let you launch unattended into that repo.
  - blocked-by: agree the cache and re-score policy (scores go stale)

### Brainstorm: what the breakdown step should look like

- [ ] `[ENG]` **The breakdown writes items in the tracker's own tags and sizes**
  - created: 2026-10-08
  - source: brainstorm deliverables/brainstorms/2026-10-08-what-the-breakdown-step-should-look-like.md, 2026-10-08
  - kind: chore
  - size: S
  `itemBlock` in `src/trackers.ts` stamps `[ENG]` on every bullet it writes, and `parseBreakdown`
  accepts sizes from a constant (`SIZES`) rather than from the tracker. The checklist header
  defines four source tags (`[ENG]` `[DEBT]` `[OSS]` `[DOC]`) and the proposer is told to use the
  tracker's words, but the proposal format gives it no way to say the tag, so a `kind: doc` item
  lands on the board as `[ENG]`. The mission writer in `src/missions.ts` shares the default.
  What to do: read the tag and size vocabulary from the tracker being written into (its header
  note, or the tags already on its items), let a proposed item carry its tag (a `tag:` field, or
  a kind-to-tag mapping the tracker declares), write that tag instead of the constant, and have
  the parser list a tag or size the tracker does not use as a problem. Why now rather than
  later: it is the one piece of the just-built breakdown that writes something wrong rather than
  something deferred, every approve from today on produces it, and the plan is a paragraph.

### Mission: Mission page and inbox

- [ ] `[ENG]` **Mission: Mission page and inbox**
  - created: 2026-10-13
  - source: Strike Lead interview, 2026-10-13
  - kind: mission
  - mission: mission-page-and-inbox
  - plan: deliverables/missions/mission-page-and-inbox.md
  Build the UI Cory chose in `deliverables/plans/mission-ui-2026-10-13.md`: the workspace becomes an inbox grouped by what needs him (Needs you, Working, Ready to review, Done); the mission page gets four fixed anchors (The ask, Plan, Progress, Result) in a left rail, one status word, and updates from a server stream; every question from an agent is a feed entry with its answers as buttons, repeated in the inbox and pushed as a macOS notification; a reply box to the Strike Lead sits at the bottom of Progress. The mockups to match are served by the app at `/mockups/mission.html` and `/mockups/question-queue.html#b` (read them in a browser with `node tools/cdp.mjs <url> --shot out.png`, and read their source in `.ui-design/mockups/`). This mission is deliberately not the palette (a variants round later), not the map view, and not a change to the protocol in `src/missions.ts` beyond what the view needs. Nothing here adds a dependency or a build step (decision M2), and the design contract in `.ui-design/system.md` holds: its tokens, its lamps (`web/lamp.js`), its strips, no unicode glyphs for icons.
  Milestone 1 — The record speaks the page's language: done when `npm test` passes, `GET /api/missions/<id>?project=<p>` on a mission record returns `word`, `questions` and `feed`, `GET /api/missions/<id>/stream` sends a `data:` event within two seconds of the record being written, and `POST /api/missions/<id>/say` appends a decision line to the ledger
  Milestone 2 — The mission page: four anchors: done when with the server running, `node tools/cdp.mjs "http://localhost:8767/mission.html?project=maverick&mission=mission-page-and-inbox" --eval check.js` (write `check.js` to count them) reports four anchor links, a status word, the plan's milestones with their tasks' intent lines, a feed with entries, and no `window.prompt` or `window.confirm` anywhere under `web/mission*`; and `npm run lint` passes
  Milestone 3 — The workspace is the inbox: done when with the server running, the workspace (`/?view=workspace`) renders four groups in the order Needs you, Working, Ready to review, Done, a mission's open question appears as a row in Needs you with an Answer button that posts the same route the mission page uses, and `npm run lint` passes
  Milestone 4 — The question reaches you, and the page is where you start: done when `npm test` and `npm run lint` pass; `test/notify.test.ts` pins which questions are new; the app opens on the workspace of the last project; the docs name the four anchors, the inbox and the status words

- [ ] `[ENG]` **Questions and the status word**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 1
  - mission: mission-page-and-inbox
  - milestone: 1
  - repo: root
  Write `src/questions.ts`, pure functions over a `Mission` (the type in `src/missions.ts`; import the types only, do not edit that file). Export `statusWord(mission: Mission): "working" | "waiting for you" | "error" | "done"`: `done` for `closed` and `review` with nothing held; `waiting for you` when any task is `handed-back`, any milestone carries a `hold`, the mission has `escalation` or `trouble`, is `paused`, or is `planned` (the gate); `error` when `trouble` names a failure the person cannot act on (the report could not be written, a proof runner died: the strings in `src/missions.ts` that set `trouble` tell you which); otherwise `working`. Export `questionsOf(mission: Mission): Question[]` where `Question` is the contract below: one per handed-back task (answers: send it out again → `POST tasks/<id>/retry`; accept it over the RIO → `POST tasks/<id>/accept` with `{ note }`; the body is the task title, attempt count, verdict and the first BLOCKER line from `mission.findings?.[id]` when the view carries findings, else the task `note`), one per held milestone (kind from `hold.kind`; answers: release → `POST milestones/<n>/release` with `{ note }`, and for a landing hold "try landing again" → `POST land`), one for `escalation` (kind `plan`; answers: resume → `POST resume`, pause → `POST pause`), one when `paused` (answer: resume), one at the gate when `status === "planned"` (kind `gate`; answer: approve → `POST approve`). Every answer carries `label`, `method`, `path` relative to `/api/missions/<id>/`, optional `body` keys the page must fill (`note`), and `primary: true` on exactly one answer per question. Questions are ordered oldest first by the timestamp you can find (hold.at, task.review?.at, else mission.created). `test/questions.test.ts` builds missions by hand (see `test/missions.test.ts` for the shapes) and pins every kind, the ordering, one primary per question, and all four words. No I/O in this file.

- [ ] `[ENG]` **The feed from the ledger**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 1
  - mission: mission-page-and-inbox
  - milestone: 1
  - repo: root
  Write `src/feed.ts`: `feedOf(log: string[], mission: Mission): FeedEntry[]` turning the plan's `## Log` lines (the ledger; `parsePlan(...).log` returns them, each `<ISO stamp> <text>`, with the marks `decision:`, `auto:` and `held:` that `src/report.ts` already reads with `DECISION` and `AUTOMATIC`; read `transitions()` and `recorded()` in `src/missions.ts` for every line shape the ledger can hold) into typed entries, oldest first: `kind` is `question` for `held:` lines and for lines that hand a task back, `response` for a pass, a merge, a landing and a decision line, `error` for a fail, a failed proof, a collision, `action` for a launch, a spawn, a RIO sent in, a merge attempt, and `thought` for anything else. `who` is `you` for `decision:` lines, `RIO` when the line names a verdict, `Wingman` when it names a hand-off from a task, else `Maverick`. `milestone` and `taskId` are filled when the line names `milestone N` or a task id (`m\d+-t\d+`). `text` is the line without its stamp and mark. Lines the parser cannot read are kept as `thought` with the raw text, never dropped. `test/feed.test.ts` feeds real ledger lines (take them from `test/missions.test.ts` and `test/report.test.ts`) and pins every kind and the who rule. No I/O.

- [ ] `[ENG]` **The view, the stream and the reply**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 1
  - mission: mission-page-and-inbox
  - milestone: 1
  - repo: root
  In `src/missions.ts`, make `missionView` also return `word: statusWord(mission)`, `questions: questionsOf({ ...mission, findings })` and `feed: feedOf(log, mission)` where `log` is the ledger: read the plan on the mission branch the way `missionReport` does (`ledgerRepoFor` and the integration worktree path; `parsePlan(text).log`), empty when the mission is not approved yet or the file cannot be read, never a throw. Add `export const sayToStrikeLead(project, id, text)`: appends `decision: Cory to the Strike Lead: <text>` to the ledger through the same write path every other ledger line uses (`writeThenSync` with a note; read how `pauseMission` records its note) and, when `mission.interview?.terminalId` names a terminal that is still open, sends the text plus a newline into it with the terminal module's input function (`server.ts` shows how terminals take input); return `{ ok: true, sent: boolean }`. In `server.ts`: `POST /api/missions/:id/say` with `{ text }` (empty text is a 400 through the existing error path); `GET /api/missions/:id/stream` as `text/event-stream` following the pattern of `/api/transcript/stream`: write `data: <JSON of missionView>` once on connect, then whenever the mission record file changes (watch the file at `missionPath`, with a 1 s poll as the backstop, and a `: ping` comment every 15 s); stop everything on `close`. Extend the route regex that lists actions. Tests in `test/missions.test.ts`: `missionView` carries the three new fields on a fixture mission with a ledger (use `tempRepo` from `test/fixtures.ts`), and `sayToStrikeLead` writes the line and reports `sent: false` with no terminal.

- [ ] `[ENG]` **The shell**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 2
  - mission: mission-page-and-inbox
  - milestone: 2
  - repo: root
  Rewrite the mission page as the shell of `/mockups/mission.html`: the bar as it is today (keep `#back`, `#crumb`, `#status`, `#board-link`), then a two-column page, a sticky left rail (200px) and content (max 760px). The rail shows the status word from `view.word` as a chip (`waiting for you` in caution, `done` in hud, `error` in threat, `working` plain) and four anchor links, The ask, Plan, Progress, Result, each with a small count (Plan: milestone n of N; Progress: open questions or `live`; Result: `not yet` until something merged). Each anchor scrolls to a `<section>` of that id; the one in view is marked `on` with an IntersectionObserver. The ask section is the shell's own: `mission.name` as the display name, `mission.brief` as the sentence, created and approved times. Before approval (`status` interviewing or planned) the Plan section shows what today's `renderPlan` shows (the gate: problems, overlaps, warnings, preflight, cost, the approve and interview buttons, the Strike Lead terminal) moved verbatim into the shell; after approval, Plan, Progress and Result are modules: `import("./mission/plan.js")`, `progress.js`, `result.js`, each mounted with the contract below, each wrapped so a module that fails to load shows one line saying so instead of breaking the page. Link `web/mission/plan.css`, `progress.css` and `result.css` from `mission.html` (they may not exist on your branch; a missing stylesheet is harmless). Data: open `EventSource(/api/missions/<id>/stream?project=)` and call every module's `update(view)` on each event; fall back to the 8 s poll if the stream errors twice; never `replaceChildren` on the whole page after the first paint. Keep `watchSession`, `mountTerminal`, `detachTerminal` and the `act` helper from today's file and hand them to modules through `ctx` (`ctx.openSession(taskId)` mounts the task's session, Wingman or RIO, under the element the module passes). Delete every `window.prompt` and `window.confirm` in the file; a module asks with its own note field. Keep `mission.css` to the shell's own rules and the tokens; nothing a module owns.

- [ ] `[ENG]` **The plan module**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 2
  - mission: mission-page-and-inbox
  - milestone: 2
  - repo: root
  Write `web/mission/plan.js` per the module contract, matching the Plan section of `/mockups/mission.html`: one `<details class="step">` per milestone, open unless done, a lamp (`ctx.lamp`), `Milestone n` and the title, one status word on the right (`done <time>`, `waiting for you`, `working since <time>`, `not started`) derived from the milestone (`merged`, `hold`, tasks' statuses, `dispatched`), the done-when line as prose under the heading, then one row per task: lamp by task status (the map in the mockup), title, the task's `intent` as a second line, the status word with attempt count, `after <task title>` for a pending task whose `needs` are not all passed, and for a flying, reviewing or handed-back task a link `open the session` that calls `ctx.openSession(task.id)` and takes the session panel under the row. A handed-back task shows the question's answers inline: find the question for the task in `view.questions` and render each answer as a button that calls `ctx.act(answer.path, body)` with a note field beside the primary when the answer wants one; no prompt. `update(view)` patches in place by id (keep a map of row elements), never rebuilding, so an open session stays open. The milestone walkthrough controls that today's `walkthroughSection` renders stay available here under a done milestone, unchanged in behaviour. Style in `plan.css` with the tokens; nothing in `mission.css`.

- [ ] `[ENG]` **The progress module**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 2
  - mission: mission-page-and-inbox
  - milestone: 2
  - repo: root
  Write `web/mission/progress.js` per the module contract, matching the Progress section of `/mockups/mission.html`: at the top, every open question from `view.questions` pinned as one line each with a lock lamp and `answer below`; then the feed from `view.feed`, oldest first, grouped under a small heading whenever the milestone changes (`At the gate`, `milestone 1, <title>`), each entry a row of time, lamp by kind, `who` in weight, the text, and a mono `where` line naming the task when the entry has one; `question` entries that are still open (match by task or milestone with `view.questions`) carry their answers as buttons and a note field, in a caution ring, exactly like the mockup; an `error` entry's who is in threat, a `response` in hud. Under the feed, a live line (`swept <n> s ago`, from the stream's event time) and the reply box: a text input and a `send` button posting `{ text }` to `say` through `ctx.post`, clearing on success and showing the server's `sent` flag as `the Strike Lead has it` or `kept in the ledger; no Strike Lead session is open`. `update(view)` appends new entries at the bottom and removes answered questions' buttons; it does not rebuild the list. Scroll to a question when the page's hash names it. Style in `progress.css`.

- [ ] `[ENG]` **The result module**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 2
  - mission: mission-page-and-inbox
  - milestone: 2
  - repo: root
  Write `web/mission/result.js` per the module contract, matching the Result section of `/mockups/mission.html`: a summary line (`+N −M · F files · T tasks merged · on <branch>`) computed from `view.diffstat` (the strings are `git diff --stat` output per task; parse the last line for files, insertions, deletions) over tasks whose milestone has `merged`; then a list of merged tasks grouped by milestone with each task's files changed and counts (parse the stat lines; collapse to directories when a task touched more than eight files); then `To read before you merge`: every task's `carried` lines, the ones starting `unverified:` first and marked so, each with the task's title; then the milestone walkthroughs and the proof results that today's `renderReview` shows (status `review`), with the close button and its landing options moved here verbatim, no prompt. Before anything merged, the section says `not yet` and what the first landing will show. `update(view)` patches counts and lists in place. Style in `result.css`.

- [ ] `[ENG]` **Questions on the workspace feed**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 3
  - mission: mission-page-and-inbox
  - milestone: 3
  - repo: root
  Two halves. Server: `GET /api/workspace` (read `server.ts` and `src/missions.ts` for what it returns today) carries, for each mission, `word` and `questions` from `src/questions.ts`, and a `diffstat` summary string (`+N −M` over its merged tasks, computed the way `missionView` computes per-task stats, cached the same way) so a row can show it without opening the mission. Browser: write `web/inbox.js` exporting `inboxRows(mission, ctx)` per the contract: one strip per open question (`.strip.full`, the lock lamp, the question title, its body on the `strip-say` line, and its answers as buttons in the acts column; the primary answer first; a note field appears inline when an answer wants one), posting to `/api/missions/<id>/<path>?project=` through `ctx.post`, then `ctx.refresh()`. The strip grid in `web/style.css` is the one to use; add nothing to it. No prompt.

- [ ] `[ENG]` **The four groups**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 3
  - mission: mission-page-and-inbox
  - milestone: 3
  - repo: root
  In `web/command.js`, `projectSection` composes four groups in this order and nothing else at the top level: `Needs you` (sessions that are blocked or waiting, every mission's `inboxRows` from `web/inbox.js`, and the `Needs action` sessions that carry a question), `Working` (busy sessions, formations and shells, missions whose `word` is `working` as one row each with their `diffstat`), `Ready to review` (missions in `review`, sessions whose last turn was Claude's and are idle under an hour), `Done` (done and stale sessions, closed missions, the closed list). Each group is a `rack` with the existing heading pattern and count; `Needs you` keeps `.rack.needs`, the loudest. Mission rows reuse `missionRow` with the diff stats added in the `where` column. Drag and drop between formation racks keeps working; the formation tabs stay. In `web/style.css`, only what the regrouping needs (a `.rack.review` heading colour); nothing else moves. Remove the old racks that these replace (`Shells`, `Idle`, `Stale`, `Background`), folding their strips into the groups above.

- [ ] `[ENG]` **The notification**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 4
  - mission: mission-page-and-inbox
  - milestone: 4
  - repo: root
  `src/notify.ts`: `newQuestions(before: Array<{ missionId, questions }>, after: same): Array<{ missionId, missionName, question }>` returning the questions present in `after` and not in `before`, matched by `missionId` and question `id`; pure, tested in `test/notify.test.ts`. In `app/main.mjs`, after the window opens, poll `/api/workspace` every 15 s, feed each pair to `newQuestions`, and for each result fire an Electron `Notification` titled with the mission name and bodied with the question title; clicking it focuses the window and loads `/mission.html?project=<id>&mission=<id>#progress`. No dependency; `Notification` is Electron's own. Nothing fires on the first poll.

- [ ] `[ENG]` **Workspace first**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 4
  - mission: mission-page-and-inbox
  - milestone: 4
  - repo: root
  The default view is `workspace`, not `board` (`view` resolution near `console.view` in `web/app.js`); the picker remembers the last opened project in `localStorage` (`mv.project`) and opens it straight away, with the picker one click away in the bar (the brand mark already links to `/`; add a `change project` ghost button beside the project pick). Nothing else in `app.js` changes.

- [ ] `[ENG]` **The docs**
  - created: 2026-10-13
  - source: mission mission-page-and-inbox, milestone 4
  - mission: mission-page-and-inbox
  - milestone: 4
  - repo: root
  Record decision M20 in `docs/03-decisions.md` in the house shape (read M18 and M19): the four anchors, the four status words, questions as feed entries answered in place, the inbox's four groups, the reply box, with the prior art named (`deliverables/plans/mission-ui-2026-10-13.md` has it). Architecture: `web/mission/` modules and the module contract, `src/questions.ts`, `src/feed.ts`, `src/notify.ts`, the stream route. Data model: `Question`, `FeedEntry`, `word`. Runbook: the `say` route, the stream, the notification. Glossary: anchor, status word, question, inbox. README's missions paragraph says what the person sees now. No em-dashes anywhere; the house style is in `docs/05-conventions.md`.

### Mission: The result reads itself

- [ ] `[ENG]` **Mission: The result reads itself**
  - created: 2026-10-14
  - source: Strike Lead interview, 2026-10-14
  - kind: mission
  - mission: the-result-reads-itself
  - plan: deliverables/missions/the-result-reads-itself.md
  What a mission leaves for Cory to read is today a wall of prose: every RIO note and every unverified claim printed verbatim under the task it belongs to, in the Result section of the mission page. He does not usually open the code, so the notes have to carry their own meaning. Cory's call on 2026-10-14: six changes, all of them. (1) The RIO writes structure, not prose: every finding is `KIND(area, severity): headline. detail`, so a page never guesses. (2) Triage, not a list: three buckets, fix before merge, fine to ship, unverified, with counts, only the first open by default, and the rail badge says `3 to fix`, not `12 notes`. (3) Grouped by area in plain names, beside the files it is about, with the diff a click away for the times he wants it. (4) Checkboxes that mean something: read, or later, and later writes a checklist line for him; the unread count is the badge. (5) The note sits inline beside the file rows it is about. (6) Ask the record: one button runs a short read-only pass over the carried list and the report and returns three bullets. This mission builds on the mission page from `mission-page-and-inbox` (PR #16), so it flies from `main` after that lands. It is deliberately not the palette, not the map, and not a change to how RIOs judge; only to how they write it down and how it is read. Nothing adds a dependency or a build step (M2); the design contract in `.ui-design/system.md` holds; no `window.prompt` anywhere.
  Milestone 1 — Findings carry their own structure: done when `npm test` passes; `findingsOf` in `src/audits.ts` sorts `- NOTE(web/signin, ship): focus is lost. The Wingman called it out of scope.` as a note and `- BLOCKER(src/worker, fix): ...` as a blocker; `src/findings.ts` turns both new and old-style lines into `Finding` records; a RIO brief generated by `bin/maverick brief <plan> <task> --role rio` says the format in one line with an example
  Milestone 2 — The Result section is triage: done when with a server running, `node tools/cdp.mjs "http://localhost:8767/mission.html?project=maverick&mission=<a mission with carried notes>" --eval check.js` reports a Result section with three bucket headings carrying counts, the first open and the others folded, each finding as a chip plus a headline with its detail folded, grouped by area beside the file rows, a read checkbox and a later button on each, and the rail's Result badge reading `<n> to fix`; `npm run lint` passes
  Milestone 3 — Ask the record: done when `POST /api/missions/<id>/summarize` on a mission with carried notes spawns one read-only session that writes `<record dir>/<id>-summary.md` with three bullets, the record carries `summary: { at, text }` once it lands, the Result section shows the bullets under a `What I must read` heading with a `summarize` button that reads `summarizing...` while it runs, and `npm test` passes
  Milestone 4 — The decision and the docs: done when `docs/03-decisions.md` carries M21; the runbook, data model and glossary name the finding format, the three buckets, read and later, and the summary; `npm run lint` passes

- [ ] `[ENG]` **The finding record**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 1
  - mission: the-result-reads-itself
  - milestone: 1
  - repo: root
  Write `src/findings.ts`, pure. Export the `Finding` contract below and `parseFinding(line: string, taskId: string): Finding`. The line is one list item's text as `findingsOf` hands it over (the `- ` and any bold already stripped): the new shape `KIND(area, severity): headline. detail` where KIND is BLOCKER, NOTE or UNVERIFIED (case-insensitive), area is a path or a plain name (`web/signin`, `the sign-in form`), severity is one of `fix`, `ship`, `check`; and the old shape `KIND: free prose` or bare prose, where the area is `general`, the severity follows the kind (BLOCKER is `fix`, UNVERIFIED is `check`, NOTE is `ship`), and the headline is the first sentence (up to the first `. ` or the whole line under 120 characters), the detail the rest. A `carried` line that begins `unverified: ` (the way `settleReview` stores them) is an UNVERIFIED. Export `triage(findings: Finding[]): { fix: Finding[]; check: Finding[]; ship: Finding[] }`, each bucket grouped by area in first-seen order, and `areaName(area: string): string` that turns `web/signin/` into `web/signin` and leaves plain names alone. `test/findings.test.ts` pins both shapes, the fallback headline rule, every severity default, the carried `unverified:` prefix, and the triage order. No I/O.

- [ ] `[ENG]` **The RIO writes the shape, and the sorter reads it**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 1
  - mission: the-result-reads-itself
  - milestone: 1
  - repo: root
  In `src/audits.ts`, `findingsOf` accepts an optional parenthetical after the kind: `^(BLOCKER|NOTE|UNVERIFIED)(?:\([^)]*\))?:\s*(.*)$`, keeping the whole text after the colon as the finding (the parenthetical is for `src/findings.ts` to read; `findingsOf` only sorts), and the existing test at `test/missions.test.ts` gains one case per kind in the new shape. In `src/briefs.ts`, `rioBrief` tells the RIO how to write a finding, in one line placed right where it says `each starting "BLOCKER:"`: every finding is `- KIND(area, severity): headline. detail`, area the path or the plain name of what it is about, severity `fix` (must change before merge), `ship` (fine to merge as is), `check` (a claim the RIO could not verify), headline one sentence a person who will not open the code can act on, detail the evidence; with one example of each kind. `RIO_CHECKLIST` gets no new line; this is the format of the answer, not a check. `test/briefs.test.ts` pins the format line and the example in the RIO brief and its absence from the Wingman brief. `settleReview` and `verdictOf` are untouched.

- [ ] `[ENG]` **The view carries the readings and remembers what was read**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 1
  - mission: the-result-reads-itself
  - milestone: 1
  - repo: root
  Add to `MissionTask` an optional `readings?: Record<string, "read" | "later">` keyed by the finding key (contract below). In `src/missions.ts`, `missionView` adds `readings: Reading[]`: every finding from every task's `carried` lines and, for a handed-back task, from its findings file, through `parseFinding`, each with its key, task id, task title, milestone and the state from `task.readings`, triaged and grouped by area with `triage`. Export `markReading(project, id, taskId, key, state)`: a `changeMission` that sets the state, and for `later` also appends one line to the project's first tracker under its backlog heading, `- [ ] `[ENG]` **<headline>** (from mission <id>, <task title>; <area>)`, committed with the existing tracker commit path (read how `closeMission` ticks items), and writes `decision: <taskId> finding "<headline>" marked later by Cory` to the ledger. `server.ts`: `POST /api/missions/:id/tasks/:task/readings` with `{ key, state }`, added to the task route regex. Tests: a view fixture with two carried lines in each shape yields readings in triage order with the right keys; `markReading` records the state and, for `later`, the tracker line.

- [ ] `[ENG]` **The triage module**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 2
  - mission: the-result-reads-itself
  - milestone: 2
  - repo: root
  Rewrite the `To read before you merge` part of `web/mission/result.js` on `view.readings`: three sections in this order, `Fix before merge`, `Unverified`, `Fine to ship`, each a `<details>` with its count in the summary, the first open, the others folded, an empty bucket drawn as one quiet line. Inside, group by area: the area name as a small heading, then one row per finding: a chip (`fix` in threat, `check` in info, `ship` in caution, the kind spelled in the chip's title), the headline in weight, a `read` checkbox and a `later` ghost button on the right, and the detail folded under a `why` toggle, never open by default. A read finding fades; a later one shows `on the checklist`. Both post to `tasks/<task>/readings` through `ctx.act` and patch in place from the next view. Where the merged-files list draws an area that has findings, draw those findings' chips inline on that area's row too (item 5), each chip a link to the finding's row. Keep the diff-by-task list and the rest of the section as they are. Style in `result.css` with the tokens: chips at 11px tracked uppercase, nothing a person reads below 11px, a 40px row.

- [ ] `[ENG]` **The rail badge**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 2
  - mission: the-result-reads-itself
  - milestone: 2
  - repo: root
  In the shell, the Result anchor's count reads `<n> to fix` from `view.readings` (findings in the `fix` bucket not yet read), in caution when n > 0, else `<n> to read` for the rest unread, else `read`, else `not yet` before anything merged; the status word is untouched. Patch in place on every view.

- [ ] `[ENG]` **The summarizer**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 3
  - mission: the-result-reads-itself
  - milestone: 3
  - repo: root
  In `src/briefs.ts`, export `summaryBrief(ctx: { missionName: string; report: string; readings: Reading[]; file: string })`: a read-only prompt that asks for exactly three bullets a person who will not open the code can act on, ordered fix first, naming the area in plain words, written to `file`, with the same tool fence a RIO gets (`RIO_TOOLS`). In `src/missions.ts`, export `summarizeMission(project, id)`: refuses when nothing has merged or a summary is already running, writes `mission.summary = { started }`, spawns the session with `spawnBackgroundAgent` in the project path as agent `rio` with `RIO_TOOLS`, records its id in `mission.summary.claudeId`, and the sweep (`recordFinished`) reads the file when the session ends and sets `summary = { at, text }`, or `summary.failed` with the reason when the file is missing. `missionView` carries `summary`. `server.ts`: `POST /api/missions/:id/summarize`. Tests with a fake spawn (read how the sweep tests stub agents): the refusals, the record after spawn, the record after the file lands, the failure.

- [ ] `[ENG]` **The summary on the page**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 3
  - mission: the-result-reads-itself
  - milestone: 3
  - repo: root
  At the top of the Result section, `What I must read`: the three bullets from `view.summary.text` in body weight, the time it was written, and a `summarize` button (`summarize again` once one exists) that posts `summarize` through `ctx.act` and reads `summarizing...` disabled while `summary.started` is set with no `at`; a failed summary says why in one line with the button live again. Nothing merged yet: the heading says what the button will do, disabled.

- [ ] `[ENG]` **The docs**
  - created: 2026-10-14
  - source: mission the-result-reads-itself, milestone 4
  - mission: the-result-reads-itself
  - milestone: 4
  - repo: root
  Record decision M21 in the house shape (read M18 to M20): findings carry their structure at the source, the Result section is triage not a list, read and later are a person's marks with later writing the checklist, and the summary is a read-only pass over the record. Data model: `Finding`, `Reading`, `readings`, `summary`. Runbook: the readings route and the summarize route. Glossary: finding, triage, reading, summary. README's missions paragraph gains one sentence. No em-dashes.

### Mission: Progress reads itself

- [ ] `[ENG]` **Mission: Progress reads itself**
  - created: 2026-10-14
  - source: Strike Lead interview, 2026-10-14
  - kind: mission
  - mission: progress-reads-itself
  - plan: deliverables/missions/progress-reads-itself.md
  The Progress section of the mission page prints the ledger raw: one row per transition, six rows for a task's two attempts, and every `passed` line dragging the whole `[carried: ...]` blob behind it, so a flight reads as a wall. Cory's calls on 2026-10-14, after the second mission landed: (1) the ledger stops carrying the notes; a line says how many and the notes live on the task and in the findings file, which fixes the feed, the plan file on the branch and the report at once. (2) One card per task, not one row per move: a task's attempts as a compact timeline, the raw moves on demand. (3) Default to what matters: decisions, verdicts and questions show; automatic moves fold under `show every move (N)`. (4) Verdict chips, not verdict prose: `10 notes · 1 unverified` as chips that jump to the triage rows in Result. (5) Terse at the source: the RIO's headline under fifteen words, detail under three sentences; the summary exactly three bullets, each under twenty words, and the server keeps only the first three. (6) One card component for a task, a question, a finding and a summary bullet, so every section reads the same. And one more from the same look at the page: the page is one column with no boxes; the ask spans its column instead of stopping at 34 characters, and sections are set apart by space, not panels; the gate before approval is the one lifted panel. Builds on `mission-page-and-inbox` (#16) and `the-result-reads-itself` (#18), both on `main`. Not the palette, not the map, not the inbox. No dependency, no build step (M2); the design contract in `.ui-design/system.md` holds; no `window.prompt`.
  Milestone 1 — The ledger says less and the record keeps more: done when `npm test` passes; a task passing with notes writes a ledger line ending `with 10 notes carried, 1 unverified` and no `[carried:` anywhere in the plan on the mission branch; `feedOf` reads both that line and the old `[carried: ...]` shape into an entry with `counts`; `missionView` carries `moves` (one timeline per task per attempt) and a summary is at most three bullets whatever the session wrote
  Milestone 2 — Cards: done when with the server running, the mission page for `mission-page-and-inbox` shows Progress as one card per task with an attempt timeline, decisions and questions visible, automatic moves folded under a `show every move` toggle, verdict chips that scroll to a triage row, the ask spanning its column, no `.panel` on any section after approval, and `npm run lint` passes
  Milestone 3 — The decision and the docs: done when `docs/03-decisions.md` carries M22; the data model names `Move` and `counts`; the runbook names the ledger line shape and the three-bullet rule; `npm run lint` passes

- [ ] `[ENG]` **The ledger line and the feed entry**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 1
  - mission: progress-reads-itself
  - milestone: 1
  - repo: root
  In `src/missions.ts` `transitions()` (the line builder near `[carried:`), a task that passes with carried notes writes `... (RIO: pass with notes) with N notes carried, M unverified` (omit `, M unverified` when zero) and never the notes themselves; the notes stay on `task.carried` and in the findings file, which the report and the Result already read. A decision line keeps the person's full note (it is their words). In `src/feed.ts`, `FeedEntry` gains `counts?: { notes: number; unverified: number; blockers: number }`: filled from the new line shape, and, for old ledgers, from a trailing `[carried: ...]` block, which is then stripped from `text` (count `unverified:` prefixes and `UNVERIFIED(` leads as unverified). A handed-back line gets `blockers` from the `N blocker(s) open` phrase when present. Tests pin the new line, the old block stripped into counts, and a line with neither.

- [ ] `[ENG]` **Terse at the source**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 1
  - mission: progress-reads-itself
  - milestone: 1
  - repo: root
  `src/briefs.ts`: the RIO brief's finding-format line gains the length rule, headline under fifteen words and detail under three sentences, with the example trimmed to match; `summaryBrief` asks for exactly three bullets, each under twenty words, naming the area in plain words, and nothing before or after them. `src/summary.ts`, pure: `threeBullets(text: string): string` keeps the first three top-level list items of a markdown text (bullets or numbered), each cut at its first line, and returns them as three `- ` lines; a text with fewer than three list items is returned as its list items plus the first sentence of any prose as a bullet, never more than three. `test/summary.test.ts` pins the cut, a numbered list, prose only, and an empty text (empty string back). `test/briefs.test.ts` pins both rules.

- [ ] `[ENG]` **Moves on the view, bullets on the record**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 1
  - mission: progress-reads-itself
  - milestone: 1
  - repo: root
  `missionView` adds `moves: Move[]` (contract below) derived from the feed: for each task, one `Move` per attempt with the stamps of its launch, hand-off (`built`), review start, and its end (`passed`, `handed-back`, or `retry` when the next attempt launched), the verdict and the `counts` from the passed or handed-back entry; attempts are numbered from the launches in order. `settleSummary` stores `threeBullets(text)` as `summary.text` and the raw text as `summary.raw`. Tests: a ledger with one task over two attempts yields two moves with the right stamps and verdicts; a summary file with five bullets lands as three.

- [ ] `[ENG]` **The card**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 2
  - mission: progress-reads-itself
  - milestone: 2
  - repo: root
  Write `web/card.js` exporting `card(spec, ctx)` per the contract below: a 40 px head row (lamp or kind glyph, title in weight, chips on the right, an optional act button) and a body that folds (`headline` always shown, `detail` under a `why` toggle, closed by default), plus `update(spec)` that patches text, chips and state in place by key and never rebuilds an open fold. Chips use the existing `.chip` class with the three severity colours scoped under `.card`. `card.css` carries the tokens' densities: 40 px row, 13.5 px title, 11 px tracked chips, 8 px between rows, 16 px between cards. Keyboard: the head is a button when the card folds; focus visible. Render a page of cards in headless Chrome at 1440 and 390 before you stop.

- [ ] `[ENG]` **Progress as cards**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 2
  - mission: progress-reads-itself
  - milestone: 2
  - repo: root
  Rewrite `web/mission/progress.js` on `card` and `view.moves`: the open questions stay pinned at the top as question cards (answers through `answerControls` as today); then one card per task, in plan order, grouped under its milestone heading, whose head row shows the task's lamp, title and the chips of its last move (`2 attempts`, `10 notes`, `1 unverified`, `blocker`) and whose body is the attempt timeline, one line per attempt: `attempt 1 · out 09:42 · built 09:45 · reviewed 09:48 · pass with notes`, the verdict as a chip that scrolls to the matching triage rows in Result (`#rd-<taskId>` anchors from the result module; link by task id). Decisions (`who: you`) are their own cards in time order between the task cards they concern, with the full note folded. Everything else, every automatic move, is folded under one `show every move (N)` toggle at the bottom of each milestone group that reveals the raw feed rows as today. The reply box stays at the bottom. `update(view)` patches by task id and attempt.

- [ ] `[ENG]` **Result and the summary on cards**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 2
  - mission: progress-reads-itself
  - milestone: 2
  - repo: root
  The triage rows become cards: chip, headline, read box and later button on the head row, detail folded, the same `#rd-<key>` ids kept so chips elsewhere still land. The three summary bullets become three cards under `What I must read`, each with a chip for the bucket it names when the bullet starts with `fix`, `check` or `ship`. `result.css` loses whatever `card.css` now carries.

- [ ] `[ENG]` **One column, no boxes**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 2
  - mission: progress-reads-itself
  - milestone: 2
  - repo: root
  After approval the page's sections are set apart by space, not panels: no `.panel` or background on The ask, Plan, Progress or Result, 48 px between sections, a 15 px section heading. The ask's sentence spans its column (`max-width: 66ch` on the paragraph, none on the heading). Before approval the gate keeps its lifted panel (the one loud thing), and the contracts and the plan-as-written lose theirs. Drop `ship.css` from `mission.html` once nothing on the page uses it, moving the two or three rules the gate still needs into `mission.css`. Render at 1440 and 390 before you stop.

- [ ] `[ENG]` **The docs**
  - created: 2026-10-14
  - source: mission progress-reads-itself, milestone 3
  - mission: progress-reads-itself
  - milestone: 3
  - repo: root
  Record decision M22 in the house shape (read M20 and M21): the ledger says how many and the record keeps the notes, Progress is one card per task with its attempts, automatic moves fold, verdicts are chips, the RIO and the summary are terse by brief and by code, one card component, one column with no boxes. Data model: `Move`, `FeedEntry.counts`, `summary.raw`. Runbook: the ledger line shape and that old ledgers still read. Glossary: move, card. No em-dashes.

### Mission: workflow templates m1

- [x] `[ENG]` **Mission: workflow templates m1**
  - created: 2026-11-04
  - source: Strike Lead interview, 2026-11-04
  - kind: mission
  - mission: workflow-templates-m1
  - plan: deliverables/missions/workflow-templates-m1.md
  Today's mission flow, hardcoded in `src/missions.ts`, becomes a built-in template, `src/workflows/mission.json`, that every mission pins when it starts and actually runs from, behaving identically for every existing mission. This is the first brick of composable workflows (Cory, 2026-11-04: build inside Maverick, borrow Archon's ideas). It is deliberately not project templates, a picker, any UI, the canvas, skill or agent import, cost per run, an audit trail, other providers or any new dependency, and there is no change to a mission's page, ledger format or landing. No path lets a person choose a non-default template yet, so leaving out proof or a walk is reachable only from a test; whether an unverified run may land is Cory's question for the next milestone and this one does not answer it. The run ends with the work on the mission branch. Cory's call: a normal session after the run does the real `/simplify` and opens the pull request against `main`, with what `/simplify` caught under "Verified" and "Not verified" sections, and never merges it. No Wingman pushes, opens a pull request or runs that pass.
  Milestone 1 — Today's flow runs from a template: done when on the mission branch, `npm test && npm run lint` pass; `git diff --name-status main...HEAD -- test/` lists only added files, so no existing assertion changed; `test/mission-flight.test.ts` is byte-identical to the commit that first passed on unrefitted code, and it seeds its records with no template, so an older record loads, runs and lands as the default; `test/workflow-flow.test.ts` proves through the real sweep that a template leaving out proof and walkthrough skips them and that one naming another agent launches it for build, review, walkthrough and summary; and `git diff --stat main...HEAD -- web/` prints nothing

- [x] `[ENG]` **The full flight, proved on today's code**
  - created: 2026-11-04
  - source: mission workflow-templates-m1, milestone 1
  - mission: workflow-templates-m1
  - milestone: 1
  - repo: root
  One new test file that drives invented missions through the whole flow with the real `src/missions.ts`, a fake `claude` first on PATH and real git in temp repos, and pins today's behaviour before anyone refits it. This task changes no file under `src/` and no existing test: it must pass on the code as it stands, because it is the before half of a before and after. No later task may change this file. That is the proof the flow stayed identical.
  Copy the fixture approach from `test/missions.test.ts` (the fake `claude` around its line 925, `agentsSay`, `spawnedWith`, `summaryFixture`) and the rule in `test/mission-store.test.ts` that `SESSION_CONSOLE_SESSIONS` is set before `src/missions.ts` is imported. The fake must append every spawn's arguments to a log, so the test reads the whole sequence. The test plays each session's part between sweeps: commit on the task's branch and mark its agent finished, write a RIO's verdict to `task.review.file`, write a filled walkthrough document where `walkthroughFile` says. Two things will bite: the agent listing is cached for 20 seconds per project path (`agentsFor`), and `sweepSoon(project, sweepMissions, 0)` drops it where `sweepMissions` alone does not; the proof runs detached, so a test sweeps until `m.proof` appears.
  First scenario, `land: "merge"`, with a project proof command and one milestone of two tasks where the second needs the first. A record with no template field, written as a record is today, goes through `approveMission`, then: Wingman, RIO, a failing RIO verdict and the retry with a fresh Wingman, a pass, the needing task, merge onto the mission branch, proof, walkthrough builder, a walk through `recordWalkthrough` with one failed case, the fix task `m1-fix1` (M29), a re-walk, then `closeMission`, then `summarizeMission`. Second scenario, `land: "pr"`, with a fake `gh` on PATH and a local bare remote: it proves landing happens after proof and before the walkthrough builder, as `catchUp` does today, and is not repeated at close. Assert literally: the ordered list of spawns with each one's name and `--agent` and `--tools` values (a walkthrough builder has no `--agent`, a summary runs as `rio`), the final status of the mission and each task and milestone, and the ledger's lines as `writeThenSync` wrote them.
  Prove it: `node --test test/mission-flight.test.ts`, then `npm test && npm run lint`, on a branch with no change under `src/`. Put both results in the commit message. If today's code cannot be driven this way without changing `src/`, stop and say what is in the way; do not change `src/` to make it testable.

- [x] `[ENG]` **The template, its loader and its validator**
  - created: 2026-11-04
  - source: mission workflow-templates-m1, milestone 1
  - mission: workflow-templates-m1
  - milestone: 1
  - repo: root
  Create the template and the pure module that answers questions about it. `src/workflows.ts` reads no mission state from disk, spawns nothing and imports nothing from `src/missions.ts`. It may not touch `src/missions.ts`, `src/questions.ts` or `src/preflight.ts`; later tasks wire it in. Match the neighbours: plain TypeScript run directly by Node, no build step, no dependency, lowercase plain comments. The template is JSON because the project allows no YAML parser. Find the template's file with `new URL("./workflows/mission.json", import.meta.url)`, as `WALKTHROUGH_TEMPLATE` finds its file, because the packed app carries `src/**` as plain files (`app/electron-builder.yml`). Nothing machine-specific.
  `src/workflows/mission.json` follows the code's order, by Cory's call, not the older list that had land and summary after the walk. In order: `interview`, `plan-gate`, `preflight`, then a `for-each` over `milestones` holding (a `for-each` over `tasks` holding `build`, `review`), `merge`, `proof`, `land`, `walkthrough`, `walk`; then `close`, then `summary`. Landing is inside the milestone because `catchUp` lands `pr` and `push` repos after proof and before the walkthrough. `close` is `closeMission`, which tries landing again and ticks the tracker. `summary` is on demand, the button at `summarizeMission`; nothing runs it automatically. The retry after a failed review stays part of `review` with `MAX_ATTEMPTS` as its limit, and the fix round stays part of `walk`. `build` takes slot `wingmanAgent`, `review` and `summary` take slot `rioAgent`, `proof` takes slot `proof`, and `walkthrough` has no slot, so it launches with no `--agent` as today.
  The validator accepts only today's order. It refuses a reordered template, an unknown stage, an unknown kind, each with a message naming the stage. `proof`, `walkthrough` with `walk` (only together), and `summary` may be left out. Everything else, including `interview` and `preflight`, may not, and leaving one out is refused by name. An `agent` field is allowed only on `build`, `review`, `walkthrough` and `summary`; on any other stage it is refused by name, and an agent name must match the `AGENT` rule in `src/project-config.ts`, because it reaches the CLI as argv (reuse that rule, moving no code out of a file this task does not own: export nothing new from there, restate the pattern with a comment naming the source). `agentFor` returns a stage's own `agent`, else its slot's value, else undefined.
  Prove it: `test/workflows.test.ts` covers that the built-in template loads and validates; each refusal, with its message naming the stage; each permitted leaving-out; `walkthrough` without `walk` refused and the reverse; `agentFor`'s three answers; `hasStage`; `workflowOf` returning a pinned copy when there is one and the default when there is none. `npm test && npm run lint`, results in the commit message.

- [x] `[ENG]` **A mission pins its template when it starts**
  - created: 2026-11-04
  - source: mission workflow-templates-m1, milestone 1
  - mission: workflow-templates-m1
  - milestone: 1
  - repo: root
  `startMission` in `src/missions.ts` sets `template: defaultWorkflow()` on the new record, and the `Mission` interface gains `template?: Workflow`. The copy holds slot names, never resolved values: `maverick.json`'s `wingmanAgent`, `rioAgent` and `proof` are read at use, because `sweepOnce` deliberately follows the project mid-flight today and that stays. So editing a template file never changes a mission in flight, and editing `maverick.json` still does, exactly as now. A record with no `template` reads as the default through `workflowOf` and is never written back. Add no migration. This task changes no behaviour of the flow and consults the template nowhere else; the next tasks do that. The page reads nothing from the new field, and do not touch `web/`, the ledger format or `applyPlanState`. If an existing test breaks because a record gained a field, stop and say so: no existing assertion may change.
  Prove it: `test/workflow-pin.test.ts` proves a started mission carries the template on disk; changing the template the loader would return leaves that record's copy unchanged; a pre-existing record with no field, read and swept and written, still has no field and answers `workflowOf` with the default; and `test/mission-flight.test.ts` passes untouched. `npm test && npm run lint`, results in the commit message.

- [x] `[ENG]` **The template says who runs a stage**
  - created: 2026-11-04
  - source: mission workflow-templates-m1, milestone 1
  - mission: workflow-templates-m1
  - milestone: 1
  - repo: root
  Every place the flow spawns an agent asks the mission's template, through `agentFor(workflowOf(mission), <stage>, cfg)`, instead of reading the slot directly. These are the sites in `src/missions.ts`: `launch` and `handBack` (`build`), the RIO spawn in `actOn` (`review`), `commissionWalkthrough` (`walkthrough`, which passes no agent today and must still pass none under the default), and `summarizeMission` (`summary`). A named agent on `review` or `summary` keeps `RIO_TOOLS` as its fence: the template changes who runs, never the fence. Leave the Strike Lead's interview turns and the collision resolver as they are: they refuse an `agent` by Cory's call. `preflightFor` and `src/preflight.ts` check every agent the mission's template will launch rather than only the two slots, through an optional new input, so the default's checks stay the same names in the same order and `test/preflight.test.ts` passes unchanged. `previewPlan`'s `wingmanAgent` answers through the template as well. Refit, not rewrite: the statuses, `sweepOnce`, `gates` and the ledger stay. If a change looks like rewriting the sweep, stop and record it.
  Prove it: new `test/workflow-flow.test.ts`, with its own fake `claude`, drives through the real sweep. A pinned test template that names another agent for each of `build` (first launch and the retry through `handBack`), `review`, `walkthrough` and `summary` makes that stage's spawn carry that `--agent`. With the default pinned, a `wingmanAgent` and a `rioAgent` set in the project's `maverick.json` are the ones launched, so no project changes anything. Preflight fails on a pinned agent that is not installed. Then make `workflowOf` ignore the pinned copy, run the new test, show it failing, restore, and put that output in the commit message. `test/mission-flight.test.ts` passes untouched. `npm test && npm run lint`, results in the commit message.

- [x] `[ENG]` **The template decides whether proof and a walk happen**
  - created: 2026-11-04
  - source: mission workflow-templates-m1, milestone 1
  - mission: workflow-templates-m1
  - milestone: 1
  - repo: root
  The flow consults the template where it decides on the stages that may be left out. Proof: `mission.proofRequired` in `approveOnce` and `sweepOnce` becomes `Boolean(cfg.proof) && hasStage(<template>, "proof")`; the proof start in `catchUp` is guarded the same way; `briefContext` passes no proof to a Wingman or RIO brief when the stage is absent. Walk: `commissionWalkthrough`'s call in `catchUp` is skipped without the stage, and a milestone with no walk stage does not need walking. Keep `needsWalking(m)` in `src/questions.ts` as it is, because existing tests call it with one argument and `closeMission` passes it straight to `filter`, which would hand an index to a new second parameter. Add `owesWalk(mission, m)` beside it and move `done`, `notBase`, `toWalk`, `closeMission` and `missionView` onto it, with `mission` staying optional-template so the existing partial fixtures read as the default. Summary: `summarizeMission` refuses with a message naming the stage when it is absent. The stages that may not be left out (`plan-gate`, `build`, `review`, `merge`, `land`, `close`) have nothing to decide in this milestone: the validator guarantees them, so no code asks. Add no question for a person and no word on the page: without a path to a non-default template nobody reaches this but a test. Refit, not rewrite, as in the task before.
  Prove it: new `test/workflow-skip.test.ts` drives through the real sweep with a project proof command that writes a sentinel file. A pinned template with no `proof`, no `walkthrough` and no `walk` merges, runs no proof (no sentinel), spawns no builder, reaches `review`, closes without a walk and starts the next milestone without one; its Wingman and RIO briefs carry no proof line. Leaving out `summary` makes `summarizeMission` refuse. The same fixture with the default template runs the proof, spawns the builder and holds on the walk. Then make `workflowOf` ignore the pinned copy, show the new test failing, restore, and put that output in the commit message. `test/mission-flight.test.ts` passes untouched. `git diff --stat main...HEAD -- web/` prints nothing. `npm test && npm run lint`, results in the commit message.

- [x] `[ENG]` **The decision and the docs**
  - created: 2026-11-04
  - source: mission workflow-templates-m1, milestone 1
  - mission: workflow-templates-m1
  - milestone: 1
  - repo: root
  Write the decision entry in `docs/03-decisions.md` as M32, in the shape of M31 (what happened, the shape, what stays, not known, rejected). It records: Cory's calls (build inside Maverick and borrow from Archon; ordered stages with fan-out, not a free graph; one JSON file; a mission pins its template; the template follows the code's order, with landing inside the milestone and summary on demand; agents can be named for build, review, walkthrough and summary; the pull request comes from a session after the run); that slots stay live from `maverick.json` while the template is frozen; that an older record reads as the default; that whether an unverified run may land is unanswered; and the rejected free graph and YAML. Say what the full-flight test pins. Then keep the rest true: the record's new field in `docs/02-data-model.md`, the module in `docs/01-architecture.md`, a glossary line for a workflow template, and one short honest passage in `README.md` beside its passage on the Wingman and RIO agents in `maverick.json` (around line 344), which says `maverick.json` works as before and a person cannot pick another template yet. Read the code as merged on your branch, not this plan, for what you state. This repo is public: invented examples only, no real project paths. No em-dashes in anything you write. Do not touch `deliverables/CHECKLIST.md`, which Maverick owns while a mission flies, or any code.
  Prove it: `grep -n "^## M32" docs/03-decisions.md` shows the entry, the path `src/workflows/mission.json` exists as named in each doc that names it, and `npm test && npm run lint` passes. Put the results in the commit message.

### Mission: workflow templates m2

- [ ] `[ENG]` **Mission: workflow templates m2**
  - created: 2026-11-09
  - source: Strike Lead interview, 2026-11-09
  - kind: mission
  - mission: workflow-templates-m2
  - plan: deliverables/missions/workflow-templates-m2.md
  Composable workflows, milestone 2 (follows M32, PR #61). When Cory opens a mission he picks a template from cards. Maverick ships two built-ins, `mission` and `light`, and a project can keep its own at `<project>/.maverick/workflows/<id>.json`. Light is interview, plan gate, preflight, build, merge, land and close, with no RIO, proof, walkthrough, walk or summary. A run whose template leaves out review, proof or the walk is unverified, and unverified work stays on its mission branch: it may never land by pull request or push, refused at the plan gate and again at landing. The mission page says which template a mission runs, in a mono line under the title that links to a new read-only template page, and shows where the mission is in its template as a status strip in the rail. Cory's calls, 2026-11-06 and 2026-11-09, are settled and not reopened. Unverified work stays on its branch. A template may leave out review. The interview and plan gate stay required. Mission is preselected. The read-only template page is in this mission. The cards, strip, line and page follow the picks in `.ui-design/mockups/workflow-templates-round-1.html` (22, 28, 34, 39), with the flow drawn per editor round 1 (1, 7, 11). The one existing assertion allowed to change is the word `"review"` in the "may not be left out" list in `test/workflows.test.ts`. Deliberately not in this mission: editing or creating templates in a page (the canvas), reordering stages, leaving out the interview or plan gate, importing skills or agents, cost per run, an audit trail, other providers, phone control, and any new dependency. Project templates are written by hand as JSON. No dependencies, no build step, no database, and nothing machine-specific in the code. Fixtures use invented projects. The run ends with the work on the mission branch. A normal session after it runs the real `/simplify` and opens the pull request against `main`, with what `/simplify` caught under "Verified" and "Not verified" sections. Nobody merges during the run, and no Wingman pushes, opens a pull request or runs that pass.
  Milestone 1 — Pick a template, fly Light, and keep unverified work on its branch: done when on the mission branch, `npm test && npm run lint` and `node tools/ui-check.mjs` pass; `git diff main...HEAD -- test/` changes no existing line except the word `"review"` dropped from the "may not be left out" list in `test/workflows.test.ts`, and `test/mission-flight.test.ts` is untouched; `test/workflow-light.test.ts` flies a Light mission through the real sweep to closed with only Wingmen spawned (no RIO, proof, walkthrough or summary); `test/workflow-landing.test.ts` proves the plan gate and landing each refuse an unverified `pr` or `push` repo, and fails when either guard is removed; ui-audit grades the new-mission dialog, the mission page (full and Light) and the template page A at 390 and 1280 wide in light and dark; and one real Light mission flown from the mission branch's own server closes with its work on its mission branch and nothing pushed

- [ ] `[ENG]` **Templates: Light, a review-optional validator, names, project files and the unverified rule**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  Grow `src/workflows.ts` (M32) and keep it pure about templates. It reads no mission state, spawns nothing and imports nothing from `src/missions.ts`. Do not touch `src/missions.ts`, `src/preflight.ts`, `server.ts` or `web/`; later tasks wire this in. Match the neighbours: plain TypeScript run directly by Node, lowercase plain comments, no dependency.
  Changes. (1) `review` becomes optional in the validator's `TODAY` rules. Everything else stays as it is: interview, plan gate, preflight, build, merge, land and close may not be left out, and walkthrough and walk only together. (2) A workflow may carry optional top-level `name` and `description` strings. Any other unknown field is still refused, and `id` must match `^[a-z0-9][a-z0-9-]*$` because it names a file and reaches a URL. (3) Add `name` and `description` to `src/workflows/mission.json` ("Mission"; "The full flight: every task reviewed by a RIO, the proof on the merged tree, and a walk before it lands.") and change nothing else in it. (4) Ship `src/workflows/light.json`: id `light`, name "Light", description "Explore fast: build and merge, with no review, proof or walk.", stages interview, plan-gate, preflight, milestones (tasks (build), merge, land), close. Find it beside `mission.json` with `new URL(..., import.meta.url)`, as `MISSION_TEMPLATE` does. (5) `unverified(w)` is true when `w` lacks any of `review`, `proof` or `walk`, and this is the only place the question is asked. (6) `builtInWorkflows()` returns mission and light, validated and frozen. (7) `templatesFor(projectPath)` reads `<projectPath>/.maverick/workflows/*.json` and returns the contract's `TemplateChoice[]`: built-ins first, then project files by id. A project file with a built-in's id replaces it in place. A file whose `id` differs from its file name, that is not JSON, or that fails validation becomes a choice with `error` set to the message and no `template`. A missing folder is no project templates, and any other read error throws, naming the folder. (8) `chooseTemplate(projectPath, id = "mission")` returns the chosen choice's template, or throws the choice's error, or throws "no template <id>". So a project whose `mission.json` is broken refuses a start rather than silently running the built-in.
  In `test/workflows.test.ts`, change exactly one thing: drop `"review"` from the list in "each stage that may not be left out is refused by name". No other line in any existing test changes. Prove it: new `test/workflow-templates.test.ts` covers light loading and being unverified, mission being verified, leaving out each of review, proof and walk making a template unverified, `name` and `description` accepted, a bad id refused, an unknown field still refused, a project override, a broken file and a mismatched id each listed with their messages, a missing folder, and `chooseTemplate`'s three outcomes, using invented projects in temp folders. Then `git diff main -- test/workflows.test.ts` shows the one word, and `npm test && npm run lint` pass, with the results in the commit message.

- [ ] `[ENG]` **The templates a project offers, over the API**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  Add `GET /api/workflows?project=<id>`, which returns `templatesFor(project.path)` as `TemplateChoice[]`, and `GET /api/workflows/<templateId>?project=<id>`, which returns one choice with its `template`, or 404 naming the id. Resolve the project with `requireProject`, as the mission routes do. Look a template up in the list `templatesFor` returns, and never build a path from the URL. Put the routes beside `/api/missions` in `server.ts` and match its style. Do not touch `src/missions.ts` or `web/`. The mission's pinned copy is m1-t3's. A broken template file must not break the list: it is a choice with `error`, and the route answers 200.
  Prove it: `test/workflows-api.test.ts` starts the real server on a free port against temp `SESSION_CONSOLE_*` folders, as `test/http-writes.test.ts` does, with an invented project holding one good and one broken template. It asserts the list (mission, light, the good file and the broken one with its message), one template fetched by id, a 404 for an unknown id, and that `../` in an id is refused. `npm test && npm run lint`, with the results in the commit message.

- [ ] `[ENG]` **A mission starts from the chosen template, and its view says which and where it is**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  `startMission` takes an optional template id as a new last parameter and pins `chooseTemplate(project.path, id)`. With no id it chooses `mission`, which for a project with no `.maverick/workflows/` is exactly today's `defaultWorkflow()`. `breakdowns.ts` keeps calling it with no id. `POST /api/missions` passes `body.template` through. `GET /api/workflows/<id>?project=&mission=<missionId>` returns that mission's pinned copy through `workflowOf`, so editing or deleting a project template changes no mission already started. An older record with no `template` reads as `mission`.
  `missionView` keeps not sending the raw template, but it gains `workflow` (the contract): id, name, `unverified(...)`, and `flight`, the stages the strip draws. `flight` comes from a pure exported `flightOf(mission)`. Its labels, in order, are Interview, Plan gate, Preflight, Build, Review, Merge, Proof, Land, Walk and Close (walkthrough folds into Walk, and summary is on demand and not drawn). It holds only the stages the pinned template has, each `done`, `now` or `next`, read from the record: `interviewing` is Interview, `planned` is Plan gate, flying reads the first milestone not done (tasks flying or pending is Build, reviewing is Review, every task passed and not merged is Merge, merged and not proved is Proof, a repo landing is Land, owing a walk is Walk), `review` is Close now, and `closed` is all done. Build and Review carry a count ("2 of 3"). Do not touch `web/`, the ledger format, `sweepOnce`, `actOn`, landing or briefs: those are m1-t4's and m1-t5's.
  Prove it: `test/workflow-start.test.ts` covers a start with no id pinning the same template as today, a start choosing `light` pinning light, a start on a broken project `mission.json` refused with the validator's message, an edit to the project's file after start leaving the pinned copy unchanged and served by the `mission=` route, `missionView` carrying `workflow` and never `template`, and `flightOf` across every status for both templates. `test/mission-flight.test.ts` passes untouched. `npm test && npm run lint`, with the results in the commit message.

- [ ] `[ENG]` **Light flies: a built task passes with no review, and the plan, briefs and interview follow the template**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  Refit, not rewrite (M32): the statuses, `sweepOnce`, `gates` and the ledger format stay. (1) In `actOn`, a `built` task under a template with no `review` stage becomes `passed`, with no RIO spawned. The ledger shows it as `built to passed`. The note says "no review in this template", with no `RIO:` part, so no line claims a review. (2) `parsePlan` takes an optional `{ walk: boolean }` and does not require a `_walk:_` line when `walk` is false. `approveOnce` and `previewPlan` pass whether the pinned template has a walk. The default keeps today's rule. (3) `costOf` and `estimateOf` count a RIO per task only when the template reviews. (4) The Strike Lead's interview prompt, built beside `PLAN_FORMAT`, names the template, lists the stages this mission runs, and says where the work will end up. Under an unverified template it says plainly that there is no review, proof or walk, that the work stays on its mission branch, that the plan must promise none of them and leaves out `_walk:_`, and that a repo set to land by `pr` or `push` will be refused at the gate, which it tells Cory in its first round. Under `mission` the prompt is unchanged. (5) `wingmanBrief` in `src/briefs.ts`, under a template with no review, drops "A RIO that is not you will check the work" and says instead: "No RIO reviews this mission: its template leaves review out, so what you commit is merged as you leave it. Check the list yourself." It keeps the checklist and the proof lines. The default brief is unchanged byte for byte. (6) Make `.claude/agents/wingman.md`'s line 82 paragraph conditional ("unless your brief says this mission has no RIO") and change nothing else. Under Light there is no summary: `summarizeMission` already refuses, so leave it.
  Prove it: `test/workflow-light.test.ts` uses `test/flight-harness.ts` and its fake `claude` to fly a pinned-Light mission with one milestone of two tasks, the second needing the first, from `approveMission` to `closeMission` through the real sweep. It asserts literally the ordered spawn list (two Wingmen and nothing else), each task `passed` with no `review`, the milestone merged with no proof, no walkthrough commissioned, the mission reaching `review` and then `closed`, and the ledger lines. A plan with no `_walk:_` line parses under Light and is refused under `mission`. The Light Wingman brief has no RIO promise and the default brief is unchanged. The interview prompt under Light names the stages and the branch. `test/mission-flight.test.ts` passes untouched. `npm test && npm run lint`, with the results in the commit message.

- [ ] `[ENG]` **Unverified work can't land: refused at the gate and at landing**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  (1) Preflight. `PreflightInput` gains `unverified?: boolean`, and `rioAgent` becomes optional. `preflightFor` passes `unverified(workflowOf(mission))`, and passes `rioAgent` only when the template reviews, so a Light mission in a project with no `rio.md` is not refused for it. Under `unverified`, every repo in `remote` gets a refusing `landing` check named `unverified landing for <label>`, whose detail says: "<label> is set to land by <pr|push>, but this mission's template leaves out <review, proof, walk>, so its work stays on its mission branch; set <label>'s land to merge in maverick.json, or choose a template that verifies". The default template's checks stay the same names in the same order, and `test/preflight.test.ts` passes unchanged. (2) Landing. `landTheWork` refuses, per repo, any `pr` or `push` landing under an unverified template: it pushes nothing, opens nothing, and adds that repo and reason to `failed`. So `catchUp` holds the milestone on `landing`, and `closeMission` refuses, even when `maverick.json` changed mid-flight and `landAgain` followed it. (3) The release must work. Today `landAgain` on a single-repo mission throws "nothing was waiting to land" once `followLanding` has moved the repo back to `merge`, and that throw discards the change, so the hold can never come off (read from `src/missions.ts`, not yet run). Make a follow to `merge` count as a recovery, so the hold comes off and `settle` runs. The existing test of this path passes unchanged.
  Prove it: `test/workflow-landing.test.ts` covers the gate refusing a Light plan with a `pr` repo and a `push` repo, each named, and passing it with `merge`. A Light mission whose `maverick.json` flips to `pr` mid-flight is refused at `landAgain` and at `closeMission`, with no push, no `gh` call (fake `gh` on PATH logging calls) and a landing hold. Setting the project back to `merge` and landing again releases the hold on a single-repo mission. A full `mission` landing by `pr` still lands as today. Then remove the preflight guard, run the test and see the gate cases fail; restore it; remove the landing guard, run the test and see the landing cases fail; restore it. Put both failing outputs in the commit message. `test/mission-flight.test.ts` passes untouched. `npm test && npm run lint`, with the results in the commit message.

- [ ] `[ENG]` **Template cards in the new-mission dialog**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  Build cell 22 of `.ui-design/mockups/workflow-templates-round-1.html` and follow its closing rules 1, 2 and 6. `ask()` in `web/app.js` gains an optional `choices` option: a list of `{ value, name, description, note?, error? }` and the selected value. It draws the new template card under the text field, one per row, as a radio group: one Tab stop, arrows move and choose, `aria-checked`, the selected card on `--panel` with a 2px accent ring, and a disabled card for `error` with the message in mono `--threat`. It resolves `{ text, choice }` when choices are given. Every other `ask()` call is untouched and behaves as today. In `web/command.js`, `newMission` fetches `GET /api/workflows?project=` before the second dialog, passes the choices (an unverified one gets the note "unverified: stays on its mission branch") with `mission` selected, and posts `template` with the name and brief. If the fetch fails, say so through `failed()` and do not open the dialog. Styles go in `web/style.css` beside `.ask`, using only existing tokens. Do not touch the mission page, `server.ts` or `src/`.
  Prove it: serve the branch on the invented Harbor project as `tools/ui-check.mjs` does, with a project template and a broken one, and grade the dialog with ui-audit (the `MAVERICK_UI_AUDIT` scripts: `scan.mjs`, then `grade.mjs`) at 390 and 1280 in light and dark. Put the grade card in the commit message and the screenshots where the brief says. Enter with no change opens a Mission. `node tools/ui-check.mjs`, `npm test && npm run lint`, with the results in the commit message. Report the grade; do not judge it.

- [ ] `[ENG]` **The mission page: the template line, the status strip, and a Light result**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  Build cells 34 and 28 and follow closing rules 3, 4 and 6. In `renderAsk`, under the `h1`, add the template line in the `.mv-ask-meta` mono style: "runs <a>light</a> · unverified: stays on its mission branch", or "runs <a>mission</a>". The name links to `/workflow.html?project=<id>&mission=<missionId>`. It reads `mission.workflow` from the view (the contract), and an older view without it reads as mission. In the rail, between `#word` and `.mv-anchors`, add the status strip: `mission.workflow.flight` as a list with done, now and next marks and the count, left-out stages not drawn, and at 390 under the word, above the content, as the rail's `display: contents` already orders it. Under an unverified template, the Result section draws no summarize button and no "What I must read" panel, the walks list says nothing about proof or walking, and the closing copy says the work stays on its mission branch, which is where Cory takes it by hand. Use existing tokens only, and no colour for "unverified". Do not touch `web/app.js`, `web/command.js` or `src/`.
  Prove it: on the invented Harbor fixtures `tools/ui-check.mjs` serves, render a full mission flying, a Light mission flying, a Light mission at review, and an older record with no `workflow`. Grade the mission page with ui-audit at 390 and 1280 in light and dark, and put the grade card in the commit message. `node tools/ui-check.mjs`, `npm test && npm run lint`, with the results in the commit message. Report the grade; do not judge it.

- [ ] `[ENG]` **The read-only template page**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  A new page, `web/workflow.html`, built from cell 39 and closing rule 5, with the flow drawn per `.ui-design/mockups/workflow-editor-round-1.html` picks 1 (left to right, wires), 7 (for-each as splay and rejoin), and 11 (card steps with ports). It is read-only, with no drag, add or delete. `?project=&id=` loads `GET /api/workflows/<id>`, and `?project=&mission=` loads that mission's pinned copy. It shows the crumb, name, description, the unverified sentence when `unverified` is true ("It leaves out review, proof and the walk, so a mission it runs stays on its mission branch, and you take the work from there by hand.", naming only what it actually leaves out), where it comes from (built-in or the project's file), then the flow and the legend. A stage the template leaves out is not drawn. Who runs each stage reads from the template (`agent`, else its slot's name). An unknown id or a broken template says so on the page, with the message. Match the other pages' bar and theme handling (`web/theme.js`, `web/page.js`, the `.bar` header as `web/mission.html` has it) and use only existing tokens. At 390 the flow scrolls sideways inside its frame and the page does not. Do not touch other pages or `src/`.
  Prove it: serve the branch on invented Harbor fixtures and grade the page with ui-audit at 390 and 1280 in light and dark for mission, light, a project template and a broken one, with the grade card in the commit message. The grid rule in `.ui-design/system.md` (a 600-character `<pre>` widens nothing) holds. `node tools/ui-check.mjs`, `npm test && npm run lint`, with the results in the commit message. Report the grade; do not judge it.

- [ ] `[ENG]` **The decision entry, the docs and the design system**
  - created: 2026-11-09
  - source: mission workflow-templates-m2, milestone 1
  - mission: workflow-templates-m2
  - milestone: 1
  - repo: root
  Write `## M33: A mission picks its template, and unverified work stays on its branch ✅ built` in `docs/03-decisions.md`, after M32 and in its voice. Cover what was decided (Cory's calls listed in this plan's intro), the shape (ordered stages still, `unverified` asked in one place, the pinned copy decides, review left out settles at `passed`, project templates at `.maverick/workflows/<id>.json` overriding built-ins), what the tests pin and what they do not, the one existing assertion changed and why, and the `landAgain` release fix. Under M32's "Not known", point to M33 for the landing question. Update the architecture row for `workflows.ts`, the data-model rows (`Workflow` gains `name` and `description`; `MissionView.workflow`), and the glossary's "Workflow template" (two built-ins, project templates, unverified). In `README.md`, replace "There is one template, and a person cannot pick another yet." with how to pick, where a project's templates live, and the rule that unverified work never lands by pull request or push. Record the template card, the status strip, the template line and the template page in `.ui-design/system.md`, from the mockup's closing rules. Change no code.
  Prove it: every path, function and file the new text names exists on the branch (`grep` each), `npm run lint` passes, and the README section reads true against the code. Results in the commit message.

## 🚧 In Progress

- [~] `[ENG]` `[L]` **The mission page and the inbox**
  - created: 2026-10-13
  - source: the first fixture flight, 2026-10-12; four options drawn from Devin, Jules, Linear, Superset, Conductor, Factory
  - kind: feature
  - plan: plans/mission-ui-2026-10-13.md
  - mission: missions/mission-page-and-inbox.md
  - status: flying overnight 2026-10-13 as a Maverick mission; Cory picked option 3 in front of 1 with 4's reply box
  The workspace as an inbox (Needs you, Working, Ready to review, Done), the mission page with four
  fixed anchors (The ask, Plan, Progress, Result) and one status word, questions as feed entries
  answered in place and pushed as a notification, a reply box to the Strike Lead. Mockups in
  `.ui-design/mockups/`, served at `/mockups/`.

## 📋 Backlog

- [ ] `[ENG]` `[M]` **Ask about a highlighted passage in a side thread that never touches the main session**
  - created: 2026-11-25
  - source: Cory, 2026-11-25, after losing his place in long terminal replies
  - kind: feature
  Highlight part of a long reply, right-click, "Discuss", and a small pop-up opens beside it. The quick follow-up runs there, with the passage as its context, and closing it puts Cory back where he was: no scrolling back, and nothing from the side thread lands in the main session's context. Open question: whether the side thread forks the main session's context (read-only) or starts fresh with only the passage.

- [ ] `[ENG]` `[M]` **Investigate prompt caching, then build it into how Maverick runs sessions**
  - created: 2026-11-25
  - source: Cory, 2026-11-25
  - kind: research, then feature
  Find out how prompt caching works for the sessions Maverick launches (what Claude Code already caches, the TTLs, what breaks a cache hit, what it saves in cost and latency), measure it on a real mission, then decide what Maverick should change, for example keeping a Wingman's prefix stable across tasks.

- [ ] `[ENG]` `[L]` **Composable workflows: Maverick runs any process from a saved template**
  - created: 2026-11-04
  - source: Cory, 2026-11-04, decided after reading Archon's code: build inside Maverick and borrow its ideas
  - kind: feature
  Milestone 1 is `deliverables/plans/mission-workflows-m1-2026-11-04.md`. After it, in order unless Cory reorders: project templates and a picker at mission start; a read-only flow view; the drag-and-drop canvas (round 1 picks: left to right, fan-outs visible and collapsible, card steps, shelf plus wire plus); importing skills and agents, including from GitHub; cost per run and an audit trail; other providers and any model. Comparison: `deliverables/plans/archon-vs-maverick-2026-11-04.html`.

- [ ] `[ENG]` `[M]` **Run and answer workflows from your phone, away from home**
  - created: 2026-11-04
  - source: Cory, 2026-11-04, after seeing Archon's remote control
  - kind: feature
  Start a workflow, see what is waiting on you, and answer it from a phone on any network. Maverick already draws at phone width and has a key-protected LAN address (`server.ts`). Still needed: a safe way in from outside, and a push when something waits. Archon stores web push subscriptions, worth reading first.

- [ ] `[ENG]` `[S]` **One torn mission record breaks every mission page, in every project, for five minutes at a time**
  - created: 2026-11-09
  - source: workflow-templates-m2 would not open; the cause was mammoth-rental's rental-watch record, torn on 2026-11-05 at 22:40 and repaired by hand on 2026-11-09 (backup kept)
  - kind: bug
  Three faults in a chain. `writeMission` (`src/missions.ts`) writes the record in place, so two writes that overlap can leave the tail of the longer one after the shorter, which is what happened (rev 806, 79 stray bytes). `readPace` reads every project's records for the gate's estimate, so one bad file fails every mission view. `measuredPace` caches the rejected promise for five minutes, so the failure outlives the repair. Fix shape: write to a temp file and rename, skip and report a record that will not parse, and cache only a successful read. Likely cause of the tear, found 2026-11-12: a second Maverick server (`node server.ts` from the main checkout, port 8767, started 2026-10-16 by a session and never stopped) was sweeping the same records with October's code, so two processes wrote one file. Stopped 2026-11-12. Nothing stops two servers sharing one records folder; a lock file in `console-sessions/` would. The rental-watch mission could not be read from 2026-11-05 to 2026-11-09, so it has not been swept since then.

- [ ] `[ENG]` `[S]` **A failed proof keeps only its last 4000 characters, so it loses which tests failed**
  - created: 2026-11-05
  - source: mission workflow-templates-m1, 2026-11-05: proof reported 2 of 294 failing, the names were gone, and two clean reruns could not name them
  - kind: bug
  `runProof` in `src/missions.ts` keeps the tail of the output, and the test reporter prints each failure where it happens, so a long run leaves only the summary. Keep every failing test's block, or write the full output to a file beside the mission record. Cause of both overnight proof failures, found 2026-11-12: the second server above ran every proof a second time at once, doubling the duration (about 150s to over 300s) and tripping time-sensitive tests. With it stopped, the proof passed 359 of 359 in 147s.

- [ ] `[ENG]` `[S]` **Study Archon's test suite and see what Maverick's should learn from it**
  - created: 2026-11-04
  - source: Cory, 2026-11-04 ("I'd love to hear more about that at some point")
  - kind: chore
  About 383k lines of test code against Maverick's 4k. A question to answer later, not work yet: what it tests that Maverick does not, and which of its methods are worth taking.

- [ ] `[ENG]` `[S]` **A server the supervisor restarted looks alive to a page that lost its terminals**
  - created: 2026-11-03
  - source: /simplify altitude pass on the supervisor (M31), 2026-11-03
  - kind: bug
  Medium, not fixed: since M31 the app's server comes back on its own, but open terminals are
  ptys held by the server process (`src/terminal.ts`), so a restart loses every one, and the
  terminal stream in `web/app.js` has no `onerror`, so its tail goes quietly dead. A boot id on
  `/api/about`, compared by the page, lets it reload and say "the server restarted; its terminals
  are gone" instead of looking alive.

- [ ] `[ENG]` `[S]` **A refused write answers 500, as if the server broke**
  - created: 2026-11-03
  - source: the HTTP write tests (#54), 2026-11-03
  - kind: bug
  Medium, not fixed in the review pass: the refusal is correct and says why, only the status is
  wrong. Every `throw new Error` a route uses to refuse bad input or a wrong state (a remove with
  no reason, a ship version like `next`, a second approve) reaches the catch-all in `server.ts` and
  answers 500; only `StaleMoveError` maps to 409. One refusal error class mapped in that catch, 400
  for bad input and 409 for a wrong state, then the tests in `test/http-writes.test.ts` assert the
  code as well as the message.

- [ ] `[ENG]` `[S]` **The Strike Lead writes unattended, fenced only by its prompt**
  - created: 2026-11-03
  - source: /code-review high over v0.3.1..main, 2026-11-03
  - kind: decision
  Medium, not fixed, because it needs Cory's call: since protocol v3 the Strike Lead runs headless
  (`claude -p --permission-mode auto`, `src/git.ts` `claudeArgs`) where it used to run in a
  terminal Cory approved edits in. "The plan document is the only file you write" is the prompt's
  rule alone. It needs Write for the plan, and `--tools` cannot fence by path, so the choices are a
  hook that refuses writes outside `deliverables/missions/`, or accepting it and saying so in M28.

- [ ] `[ENG]` `[M]` **A walk's fix task is in the ledger's log but not its items**
  - created: 2026-11-03
  - source: /simplify altitude pass on the review fixes, 2026-11-03
  - kind: chore
  Medium, worked around, not fixed at the root: plan ids are positional (`m<n>-t<i>`), so a fix task
  `m<n>-fix<r>` filed after approval never becomes an item in the ledger document, and its state
  lives only in log lines (`transitions` now reads its prior from them, which stopped the duplicate
  line on every write). M18 says a Strike Lead that lost its context resumes from the file. Root
  change: `applyPlanState` appends the fix task as an item carrying an `id:` field, `parsePlan`
  honours an explicit id outside the positional count, and the log fallback goes.

- [ ] `[ENG]` `[S]` **watchEndings remembers every session it ever saw**
  - created: 2026-11-03
  - source: /code-review high over v0.3.1..main, 2026-11-03
  - kind: chore
  Medium, not fixed: the `finished` map in `watchEndings` (`src/missions.ts`) keeps one entry per
  background session's `state.json` for the life of the server. One small entry per Wingman, RIO
  and builder, so it is a slow leak rather than a fault; prune an entry once its session is gone
  from `claude agents`.
- [ ] `[ENG]` `[S]` **Mission gate: the preflight list opens a huge blank gap between a check's name and its detail**
  - created: 2026-11-03
  - source: Cory, 2026-11-03, Realtime market-research-image-drop mission
  - kind: bug
  One long name stretches the name column for every row of the list. `.mv-preflight ul` sizes that column `auto` and `.mv-preflight li strong` is `white-space: nowrap` (`web/mission.css:137-139`), so a `human:` step, whose whole sentence is its name, sets the width and pushes every detail far to the right. Read from the CSS, not yet confirmed in a browser. Fix shape: let long names wrap, or cap the name column, and check the list with a long human step and with short names only.

- [ ] `[ENG]` `[S]` **Maverick mission chat: a fixed "plan cannot be flown" rejection still reads as a live blocker above Fire**
  - created: 2026-11-03
  - source: Cory, 2026-11-03, Realtime market-research-image-drop mission
  - kind: bug
  The old rejection and its bullet list stay in the chat history right above the Fire button, so a plan that has since passed looks blocked. Cory saw both at once and read it as Maverick offering Fire on an unflyable plan. The gate itself is correct: Fire is hidden while the plan has problems (`web/mission/lead.js:212`) and approval re-parses the plan (`src/missions.ts:1163`). Fix shape: once the plan passes, mark the earlier rejection (`sentBack` entries, written at `src/missions.ts:2499`) as resolved in the chat.

- [ ] `[ENG]` `[S]` **A milestone with no screen should not need a walkthrough**
  - created: 2026-10-28
  - source: Cory, Realtime concept-build mission, 2026-10-28 ("there are generated walkthroughs for the contract and backends so its tough")
  - kind: feature
  `needsWalking` (`src/missions.ts:1019`) asks for a walkthrough on every milestone with commits, so a
  contracts-only or backend-only milestone gets a walkthrough document with nothing to click, and Cory
  has to waive each one by hand. Decide "has a surface to walk" from the milestone's tasks (their repo
  and `touches` paths, or a plan field such as `walk: none`), skip the builder for the rest, and show
  the milestone as not needing a walk with the reason, so the result gate still says why. The frontend
  milestone that exercises the backend stays the one walked.

- [ ] `[ENG]` `[M]` **High-quality animation and toasts, in the design skill and in every UI mission**
  - created: 2026-10-15
  - source: Cory, after the three UI missions of 2026-10-14
  - kind: feature
  Three missions shipped lamps and folds but no authored motion and no toast: status still lands in a
  bar line. The gap is upstream in flynn-kit's ui-design and ui-audit skills, which ask for neither, so
  no Wingman builds them and no RIO checks for them. Add motion (loading, working, arrival, transitions
  that answer an action, reduced-motion) and toasts to `craft.md` and the audit floor there, then a
  Maverick mission that gives the workspace and the mission page both.

- [ ] `[ENG]` `[M]` **Checkbox flips from the board** — tick an item in the UI, write `- [x]` back.
  - created: 2026-09-14
- [ ] `[ENG]` `[M]` **Ship-time `release: next+1` → `next` rewrite**, today a manual edit.
  - created: 2026-09-15
- [ ] `[ENG]` `[L]` **The manager agent** — one agent whose only tools are the console API (boards,
  sessions, spawn, assign, handoffs) and which never touches code. Merges and promotions stay
  Cory's buttons.
  - created: 2026-09-14
- [ ] `[ENG]` `[M]` **"Who is behind" on the project picker** — a fix to the flow, a skill, or a
  UI-testing pattern in one repo should not leave the others behind. Decided 2026-09-16: do **not**
  build a propagation engine. Skills already propagate (one versioned `flynn-kit` plugin at user
  scope), standards already propagate (one `WORKSPACE.md`, one `check.py`). What is missing is
  visibility. Show per project: doc-standard governed or not, `RULEBOOK.md` present and newer than
  the last workspace change, readiness level, installed plugin version vs. latest. The picker
  already enumerates the repos and already has somewhere to put a badge.
  - created: 2026-09-16
  - source: Cory, 2026-09-16
  - kind: feature
- [ ] `[ENG]` `[M]` **Highlights in the ship / session review walkthrough** — _note only, not
  scoped._ The walkthrough already deep-links to the exact page under test and fills it with
  realistic data. Next step is showing the reviewer **where to look**: a highlight that flashes on
  the element and fades, the same device the Realtime tutorial uses. Lift the pattern from
  Realtime's tutorial rather than inventing one. Open: how a walkthrough step names its target
  (selector, test id, or a coordinate the QA pass captured), and whether the highlight is driven by
  the walkthrough document or by the session that wrote it.
  - created: 2026-09-16
  - source: Cory, 2026-09-16
  - kind: feature
- [ ] `[ENG]` `[M]` **Support agents other than Claude Code.** `web/providers/` already has the
  shape. Every competitor runs Codex alongside Claude; Maverick reading only one runtime is a
  ceiling, not a position.
  - created: 2026-09-16

- [~] `[ENG]` `[L]` **Planned and recurring ship days on the calendar.** The calendar today only
  plots item deadlines (`due:`) and releases already computed from the changelog. It cannot hold a
  *future* ship. Add a ship day as its own event: pick a date on the calendar, and set a recurrence
  (weekly, every other week, whatever cadence the operator picks) so the next ones are already
  there. Needs the interface (place one, set the cadence, move one, cancel one) and the backing
  record. **Decided by Cory 2026-09-17:** a schedule is the first thing the markdown trackers
  genuinely cannot hold, so it earns a new named exception, a ship dates tracker and schedule under
  `~/.claude/session-console/`. Still not a database. Notify on the morning of: "ship day". Other
  recurring notifications should hang off the same mechanism.
  **Why, from Cory 2026-09-17, mid-ship:** three weeks between ships and the pile of untested
  changes is the part that hurts. Testing is the tedious step and there is no removing it, but a
  weekly or biweekly cadence keeps each batch small enough to stomach. The cadence is the product
  feature; the calendar is where it becomes visible.
  **What it sets up (not now):** once a ship day is a scheduled event, work can fire *on* it.
  Auto-generate the session review for the batch when ship day arrives, and so on. Reason enough to
  model it as a real scheduled event rather than a reminder string.
  **Built 2026-09-18 on `feat/ship-schedule`:** `src/ship-schedule.ts` (the cadence, one-offs,
  skips, moves and shipped history, keyed to the day the cadence generated so a pushed-back day
  still knows where it was meant to be), three `/api/ship-schedule` routes, ship days on the
  calendar with drag-to-move and a drawer, the cadence control, and the ship-day banner above
  every view. Ten tests in `test/ship-schedule.test.ts`; verified in the browser against a seeded
  schedule. **Left open:** an OS-level notification, which a browser tab cannot do when it is
  closed, so it properly belongs to the Electron shell.
  - created: 2026-09-17
  - source: Cory, 2026-09-17, while shipping Realtime
  - kind: feature
  - status: merged to main 2026-10-07 (#1), pending release

- [ ] `[ENG]` `[S]` **Gamify the ship.** _Note only, not scoped._ Marking a ship complete should
  feel like something: "mission complete", with a plane getting up into the sky. Pushing a ship day
  back is the opposite: mission failed, the plane crashes and burns. Fits the callsign language the
  console already speaks (Maverick, Wingman, Strike Lead) and gives the cadence above teeth, since
  a slipped ship day should cost something visible. Open: what the animation actually is, and
  whether anything is tracked across ships (a streak) or it is purely per-event.
  - created: 2026-09-17
  - source: Cory, 2026-09-17
  - kind: feature

- [ ] `[ENG]` `[M]` **Fire an overnight build session from Maverick.** _Note only, not scoped._
  Tonight's run (2026-10-06) was set up by hand in a terminal: a queue of checklist items in
  priority order, a stop line (push and open draft PRs, never merge), and `caffeinate` to keep
  the machine awake. All of that is a form Maverick could show: pick the items, pick the stop
  line, press go, read the PRs in the morning. The Strike Lead already dispatches background
  agents; this is the same dispatch pointed at a queue instead of a plan, and the morning read is
  the session review that already exists.
  - created: 2026-10-06
  - source: Cory, 2026-10-06, going to bed
  - kind: feature

- [~] `[ENG]` `[M]` **A gated walkthrough on every mission task, the way the ship has one.** _Note
  only, not scoped._ The ship page already hosts a walkthrough document inside a step and marks the
  step done only when the human has been through it (`src/ships.ts`, the `walkthrough` step). The
  `/develop` skill now produces the same kind of walkthrough per feature. A mission is a pile of
  smaller PRs under one Strike Lead, and today a task goes `built → reviewing → passed` on the
  RIO's verdict alone; nobody walks it. Give each task (or each milestone, to be decided) the same
  hosted walkthrough and the same gate: the task is not `passed` until the walkthrough is answered,
  and the mission page shows where each one stands. Reuse the ship page's walkthrough panel and the
  `walkthrough` record on the step rather than inventing a second shape. Open: whether the Wingman
  writes the walkthrough as part of its task or the Strike Lead commissions it after the RIO passes;
  and per task vs. per milestone (per milestone matches "validation at every milestone" above).
  **Built 2026-10-06, merged 2026-10-07 (#2):** per milestone. At merge the sweep sends a session
  into the integration worktree to write the milestone's walkthrough on the mission branch; the
  milestone page hosts it through the panel lifted out of the ship page (`web/walkthrough.js`);
  `closeMission` refuses until every milestone that changed anything is walked or waived with a
  reason. The next milestone is not held; only the landing is. Decisions M12. Verified under test
  and with the page served, not yet against a live mission with real agents.
  - created: 2026-09-24
  - source: Cory, 2026-09-24
  - kind: feature
  - status: merged to main 2026-10-07 (#2), pending release

- [ ] `[ENG]` `[M]` **One response format from every agent, parsed and shown as sections.** _Note
  only, not scoped; the section list is still being decided._ Every reply Maverick reads back from
  an agent should arrive in one fixed, parseable shape, and the console should render it as
  labelled sections you can scan and skip rather than as a wall of prose. Sections named so far:
  **what changed**, **decisions** (the call, what it was chosen over, how it is set up, briefly),
  and a **TL;DR at the very bottom**. Candidates to settle: **verified** (what was actually run and
  what was not), **open** (questions, assumptions, blockers), **next**. Four to five short blocks,
  not an essay. Enforced where Maverick already writes the prompt (Wingman, RIO, Strike Lead, ship
  steps) and rendered by the transcript view, which already splits replies into events
  (`src/transcript-view.ts`). Sits underneath the event timeline item below: a structured reply is
  the last event of a turn.
  - created: 2026-09-24
  - source: Cory, 2026-09-24
  - kind: feature

- [ ] `[ENG]` `[M]` **The live stream as a timeline of events that stand out, with a running
  clock.** _Note only, not scoped._ Watching a session today is watching Claude Code's own stream:
  everything scrolls past at the same weight. Wanted: a broader, simplified view of the same
  transcript where the things that matter are distinct events you can spot at a glance, a decision,
  a change to a file, a test run and its result, a question waiting on you, and each running thing
  shows a live timer for how long it has been going. Quick to review after the fact for exactly
  what happened, without reading the whole transcript. `src/transcript-view.ts` already turns the
  jsonl into events; this is the classification and the UI on top. Pairs with the response format
  above.
  - created: 2026-09-24
  - source: Cory, 2026-09-24
  - kind: feature

### Brainstorm: what the breakdown step should look like

- [ ] `[ENG]` **Per-item edits at the breakdown gate**
  - created: 2026-10-08
  - source: brainstorm deliverables/brainstorms/2026-10-08-what-the-breakdown-step-should-look-like.md, 2026-10-08
  - kind: feature
  - size: M
  Keep, drop, resize, re-kind, or move an item between now, backlog and mission on the breakdown
  page before the one approve writes what is left. M15 rejected this for the first cut: the gate
  is whole-document, as a mission's is, and the fix for a wrong proposal is *propose again*.
  Proposed items are independent of each other, unlike milestones, so edits are sound here in a
  way they are not on a mission plan. The design constraint a plan session has to hold: the
  frozen artifact must be the *approved* list, so approve writes the edited proposal document
  back before it stamps, or the page and the file disagree, which is the exact reason M15 said
  no. Pull this up when dropping two bullets has turned into a conversation with the CAG too
  often; until then the whole-document gate stands.

- [ ] `[ENG]` **The board tells a release group from a Mission or Brainstorm group**
  - created: 2026-10-08
  - source: brainstorm deliverables/brainstorms/2026-10-08-what-the-breakdown-step-should-look-like.md, 2026-10-08
  - kind: feature
  - size: M
  Every `###` group under Priority is treated as a release: ordering, the deploy-date drawer,
  the release verbs. A `Mission:` group already bent that, and a `Brainstorm:` group now bends
  it the same way. M15 recorded the consequence and Cory's call to live with it. The brick, when
  it is picked up: read a Priority group's kind from its prefix (a release, a `Mission:`, a
  `Brainstorm:`), withhold the release verbs and the deploy-date drawer from the named kinds, and
  give a `Brainstorm:` group its own verbs (open the breakdown gate, read the brainstorm). The
  prefix is the only signal the markdown carries, which is the point: no new field, no store.

- [ ] `[ENG]` **The gate hands a now item straight to its plan session**
  - created: 2026-10-08
  - source: brainstorm deliverables/brainstorms/2026-10-08-what-the-breakdown-step-should-look-like.md, 2026-10-08
  - kind: feature
  - size: S
  A *now* item arrives unplanned on purpose, and the gate says *plan it* is its next verb, but
  that verb lives in the board drawer, so the path from the gate to the first plan session is a
  tab switch and a search. The brainstorm's stronger version, approve opens a plan interview per
  item, was turned down because six items would mean six sittings. The honest middle: after
  approve, the breakdown page lists the roadmap items it just wrote, each with a *plan it* that
  opens the same CAG plan session the drawer opens, one terminal at a time, nothing automatic.
  The gate already knows the titles and the tracker; it is one list and one existing route.

- [ ] `[ENG]` **A Strike Lead opened from a breakdown reads the brainstorm too**
  - created: 2026-10-08
  - source: brainstorm deliverables/brainstorms/2026-10-08-what-the-breakdown-step-should-look-like.md, 2026-10-08
  - kind: chore
  - size: S
  `approveBreakdown` opens the mission with the proposal as its `from` document, and the
  interview prompt says to read that document first because it holds the reasoning. It holds the
  item's body; the reasoning is in the brainstorm one folder over, which the prompt never names.
  Name both: the proposal for the item and its call, the brainstorm for the conversation that
  produced it. One line in `interviewPrompt`, or `from` becomes the brainstorm and the proposal
  is named beside it.

## ✅ Recently shipped, pending release

- [x] `[ENG]` `[L]` **Mission protocol v2** — the plan on the mission branch is the ledger, one
  brief template, a read-only `rio.md` agent, `touches` / `needs` / `deploys` with mechanical
  checks, BLOCKER / NOTE verdicts and merge-with-notes (#11, M18, M19); then dispatch by needs,
  contracts, pause-not-end, preflight, the generated report, shared environments and a proof
  (#12). Not yet flown on a live mission: the next mission on a fixture project is the test.
  Plan: plans/mission-protocol-v2-2026-10-09.md. _2026-10-09 (#11), 2026-10-11 (#12)._
- [x] `[ENG]` `[L]` **Electron shell, and Maverick posted as a free, open-source download** —
  `app/` (Electron 44, its own `package.json`), the Release workflow on a `v*` tag, the README with
  Cory's statement up front, and the public-repo files. Decision M15. Released as v0.1.0, ad-hoc
  signed; Apple Developer enrollment for a signed build is in progress.
  Plan: plans/maverick-public-release-2026-10-07.md. _2026-10-08 (#5, v0.1.0)._
- [x] `[OSS]` **MIT `LICENSE`** — the repo was public with no license, which made it legally
  unusable by anyone who found it. _2026-09-16._
- [x] `[DOC]` **`RULEBOOK.md`** — Maverick is held to the workspace standard it reads for everyone
  else. _2026-09-16._
- [x] `[DOC]` **This checklist** — Maverick now appears in its own project picker. _2026-09-16._
