# Entity peek: hover or click a PR, branch, worktree, issue or item and see where it stands

When a session or a mission page names a piece of work (`#71`, `feat/breakdown`, a worktree path,
an issue, a checklist item), the name becomes a chip. Hover shows a short card; click opens a
modal with the full breakdown. What each entity has been through is remembered across sessions.

## Cory's calls, 2026-11-30

- **Entities:** PRs, branches and worktrees, checklist items, GitHub issues. All four.
- **The estimate is derived, never guessed.** Only when a mission plan covers the entity. Anything
  else reads "no estimate". No model call. (Built as the briefing's own estimate, `estimateOf` over
  `measuredPace`, applied to what is left, rather than a separate median, so the two never
  disagree: M34.)
- **History lives in an index file** under `~/.claude/session-console/`. This is a new named
  exception to the no-store rule, and the reason is Cory's: a peek must be fast on first open,
  not rebuilt from transcripts after every restart. The index is a cache of facts the trackers,
  session records, ledgers and transcripts already hold: delete it and it rebuilds, and where it
  disagrees with them, they win.
- **Surfaces:** the session chat view and the mission page. One shared component so other pages
  can adopt it later.

## Done when

On a pull request against `main`, unmerged:

1. In the session chat view and on the mission page, a PR (`#71`, a PR URL), a branch, a
   worktree path, a GitHub issue, and a checklist item named by its bold title render as a chip.
   Code blocks are left alone. A reference that resolves to nothing stays plain text.
2. Hover (or keyboard focus) shows a card within **150ms** from the index: what it is, its state,
   who is on it now (a live session or Wingman, or nobody), last activity, and the estimate or
   "no estimate".
3. Click (or Enter) opens a modal within **1s** cold (gh calls included), with: state and CI for a
   PR or issue; commits ahead and behind and the diff stat for a branch or worktree; the plan,
   mission and task status for an item; every session that touched it, newest first, each linked;
   and the estimate with the numbers it was built from.
4. The index lives at `~/.claude/session-console/entities.json`, path from `src/config.ts`. It is
   updated when a session record is written, when a mission ledger changes, and by an
   incremental transcript scan at the offset already used by `transcript-view.ts`. Deleting it
   and reopening the app rebuilds the same history. A test proves that.
5. The estimate: a test with a fixture ledger checks the arithmetic, and a test checks that an
   entity with no plan says "no estimate".
6. `npm test && npm run lint` pass with no existing assertion changed. Measured hover and modal
   latency against the budgets above is in the PR body.
7. `ui-check` grades the session chat view and the mission page A, at 390 and 1280 wide, light
   and dark. Any new component is recorded in `.ui-design/system.md`.
8. `RULEBOOK.md` names `entities.json` among the exceptions, with the reason above. The decision
   is logged as the next M-number in `docs/03-decisions.md`.

## The shape

- `web/entity-refs.js`: what a reference looks like, shared by the page and the server.
- `src/entities.ts`: the index (scan transcripts forward, rebuild the records' part, read and
  write the file). No HTTP and no gh.
- `src/entity-facts.ts`: the catalog of what is real, the estimate, who is on it, the card and the
  breakdown.
- `server.ts`: `POST /api/entity/resolve` says which candidates are real; `GET
  /api/entity?project=&ref=` returns the card (no gh), and `&full=1` the breakdown (live `gh` and
  `git`, cached for 60s).
  `openPullRequests` and the worktree, `commitsAhead` and `diffStat` helpers in `src/git.ts` are
  reused, not duplicated.
- `web/entity-peek.js`: the chip, the card and the modal, wired into `markdown.js`'s rendering
  so the chat view and the mission page both get it from one place.
- No new dependency. No model call anywhere on the path.

## Open

- A checklist item is matched only by its exact bold title. Fuzzy matching is out of scope.
