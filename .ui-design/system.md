# Maverick design system

Recorded 2026-09-15 after the ui-design / ui-audit pass on the Workspace (command center).
Hold to these; extend rather than reinvent.

## Direction and feel

A flight deck, in Navy colours off the airframe: gull greys and silver, insignia red and blue,
white for the lifted surface. Two modes, dark (a real dark grey, `--carbon: #14171a`, not the
near-black this started on) and light (`#e4e7e9` deck, white panels); an explicit choice is
remembered in `mv.theme`, otherwise the system decides. The project being flown supplies the
accent and display face via `<project>/maverick.json`. Top Gun without costume: the jet appears
when something is happening, never on a timer, because a flyby you did not cause is weather.

## Tokens (world names)

Surfaces `--carbon` (page) → `--gunmetal` → `--steel` (panel) → `--panel` → `--panel-lifted`.
Edges `--seam-soft` / `--seam` / `--seam-strong` (rgba, never solid hex). Ink `--ink`,
`--ink-soft`, `--ink-faint` (the floor for any text a person reads), `--ink-ghost` (hairlines
and glyphs only, fails 4.5:1 on text). Signals `--hud` (good), `--caution` (needs you),
`--threat` (failing), `--cold` (idle). Model families have their own instrument palette
(`--model-fable` white, `--model-opus`, `--model-sonnet`, `--model-haiku`, `--model-other`) so
`--accent` keeps meaning "this project".

## Depth and spacing

One depth strategy: a 1px ring (`0 0 0 1px var(--seam-*)`) on every surface; an offset-and-blur
shadow only on lift (hover, popovers). Base unit 4px. Density: panels 12px 14px padding, 8px
between rows inside a panel, 16px between panels, 18px between bands, 24px between projects.
Headings carry more space above than below.

A one-column grid is written `grid-template-columns: minmax(0, 1fr)`, never a bare `display:
grid`: the implicit `auto` column grows to its widest child, so one long `<pre>` or URL widens
the whole stack and pushes right-aligned items off screen. The check: append a 600-character
`<pre>` to every grid on the page and assert no grid, and not the page, grows wider. Prose that
can carry a path or a URL (`.md`, chat text) wraps with `overflow-wrap: anywhere`, for the same reason.

## Type

Display: the project's face (Chakra Petch default) at 22px/600 for a project head, 15px/600 for
a panel title and band heading, 11px tracked uppercase for micro-labels. Body IBM Plex Sans 13
to 14px. Mono JetBrains Mono 11.5px for meta lines; every dynamic number is mono or
`tabular-nums`. Nothing a person reads sits below 11px.

## Patterns

- **Four densities, and the loudest is the one that answers the page's question.** Needs-you
  (`.rack.needs`): 56px line, 17px name, lifted `--panel-lifted`, a caution ring at 45% alpha
  you can actually see, secondary text raised to `--ink-soft` to stay readable on the brighter
  surface. Working (`.strip.full`): 46px, 15px name, the exchange. Idle/stale/done: a 40px line
  at 13.5px/500. Three lifted strips is not a hierarchy; one is.
- **The type scale has to agree with the ordering.** The racks sort by urgency, so the project
  heading is a quiet 15px tracked divider and `Needs you` is the 19px caution heading. When the
  project head was 22px and the rack head 15px, the structure sorted by urgency and the type
  sorted by project.
- **Never let `1fr` pool the slack on the column that does not need it.** The name column took
  every spare pixel (577px of void on the strip that mattered) while state, timing and path all
  truncated beside it. The name shares: `minmax(230px, 0.5fr)` on the path, fixed on the rest.
  Any cell that can ellipsise carries a `title`, or its text is unrecoverable.
- **A state colour belongs to one state.** `@keyframes arc` hardcoded `--hud`, so a *working*
  session pulsed in the colour a *finished* one is painted. A keyframe that sets colour is a
  second place a state is defined; keep the colour on the class and the motion in the keyframe.
- **A state belongs to one rack, and the lamp is the tie-breaker.** The racks filter one list
  independently, so a state named by two of them draws the same session twice. `blocked` was
  counted as finished *and* claimed by "Needs you", so one session sat in both "Needs you" and
  "Background · done", wearing a lock lamp on a strip marked `finished`. Blocked is running and
  stopped at a prompt: it is the loudest thing on the page, never the quietest. When a predicate
  and a lamp disagree about a state, the lamp is right, because it is what the pilot actually
  reads at 14px. Keep "has ended" and "the agent's own word outranks the registry" as two
  predicates; they overlap but they are not the same question.
- **The lamp is an engine, or a reticle.** Running states are an afterburner nozzle drawn off a
  photograph: a serrated petal rim (a *ring* with the teeth cut into its inner edge, never a
  filled star, which reads as a sun), a banded throat, and an iris whose area opens with heat.
  Everything reads one property, `--bloom`, 0 cold to 1 afterburner. The petals flutter while
  the engine is lit and the core flickers on a deliberately uneven cadence, because a clean
  pulse reads as a notification dot rather than combustion.
- **The two states that want the pilot are a targeting reticle, not a lamp.** Blocked is a lock:
  brackets closed on the target, a filled pip, and a burst of flicker once every five seconds
  rather than a steady blink. Your-turn is acquiring: brackets held open with the ring sweeping
  inside them. A different *form*, so a blocked session can never be mistaken for a busy one at
  20px, the lamp's size in a strip (raised from 14, Cory, 2026-11-04). Rotate the ring, not the brackets, and set `transform-box: view-box` or it spins about
  its own bounding box and wobbles.
- **The airframe is traced, never drawn.** `web/jet.js` is an F-14A generated from a photograph:
  sky cut, the mask's own border followed pixel by pixel, simplified, then the interior quantised
  into four tone bands and each region traced as its own contour. 43 paths. Regenerate it from
  the reference; do not hand-edit coordinates, which is what produced three bad jets before this.
- **Session strip** (`.strip`) — the signature. Air traffic control keeps one paper progress
  strip per flight in a rack, ordered by urgency and annotated by hand; a session is a flight.
  The line is a grid of fixed columns (`20px lamp · name 1fr · 180px state · 175px timing · 230px
  detail · 198px actions`, 14px gaps, 40px min height), labelled once per rack in its heading, so the lamp, the state and the three
  verbs share one x down the entire page however long a title runs. Right-aligning the action
  group is not enough: `close`, `stop` and `remove` differ in width, so each verb gets its own
  column (66 / 52 / 64px, 8px apart). Every verb is a `--control` tall box, and the row is 40px
  so they fit with room. A cell is read whole: a long name, state or place wraps to a second line
  rather than being cut. A strip's name is its button (Enter, a screen reader), and a click
  anywhere else on it still opens it. A strip in a column (open beside another, or in a
  formation with its lead open) has no room for six columns, so it takes the phone's line:
  the name across the top, then the state and the verbs.
- **Three densities carry the hierarchy.** `full` (needs you, working) lifts the strip, sets the
  name 15px/600 and carries the last exchange beneath the line; `line` is the bare strip at
  13.5px/500. A rack of 40px lines under one lifted strip is the whole hierarchy: no second
  colour, no border, no size ramp needed.
- **What has ended is archived.** Needs you, Working, Ready to review, Idle (a live session you
  moved on from). `Archive` is a tab, not a rack: done, stopped and down sessions, closed missions
  and closed formations, newest first under calendar headings, with find, and in the URL (`?archive=1`). By default it
  lists the person's own sessions; what the missions spawned is one toggle away, and find searches
  both. Rows are drawn only while it shows. A formation with nothing live leaves the tab row for
  it, except a crew whose mission is open: between waves of Wingmen its tab stays, with a count of 0,
  as the way to the mission (Cory, 2026-11-12). Cory, 2026-11-04: 132 finished rows buried the page. Tab counts are what is still running.
  An ended session whose review is still owed has not ended: a review stopped at a prompt or gone
  without a verdict sits in Needs you, one still running in Working, never in the archive, never
  greyed, and with no `remove` (it would drop the review). A blocked review's `open` reaches its RIO,
  the thing at the prompt, and the RIO is not drawn again as a row of its own (2026-11-10).
- **A long lane is paged the way the Archive is.** Each lane draws 20 cards, and `show more` under it
  draws 20 more beside `20 shown`; the foot is there only while there is more. `find on the board`
  over the lanes draws only the matches (title, tags, description, group name), and the lane's head
  says how many: `14 of 323`. A find always has its way out: the clear control beside the field, Escape,
  and `clear the find` on a lane it matched nothing in. The pager, the find box and the match rule
  live in `web/paged-find.js`, and the Archive moves onto it next. Display only: the tracker is
  untouched, and the pages and the find survive a write's repaint. A write never hides the card it
  placed: the lane's page is raised to reach it, and a find that would hide it is cleared, said in
  the write's own toast so its undo is not pushed off by a second one. A card carries its place in
  its group's full list, so a drop under a page or a find lands on the card it was aimed at. **A drop
  lands only among what is on show**: a group the find hid is not drawn, before or during a drag,
  because a target that appears when a card is picked up moves every target under the pointer (the
  judge measured lanes growing from 2,727 to 4,540px at dragstart). It is reached from the drawer's
  `lane` select, or by leaving the find. Done is paged like Backlog. The heaviest real tracker drew
  55,000px and 1,015 focus stops; paged it is about 4,300px and 200 (2026-11-09).
- **The four lanes are one row, and a title wraps at its words** (Cory, 2026-11-12): at 1280 with
  the sessions rail open, In progress is on the first screen. Card titles and calendar events wrap
  at spaces (`overflow-wrap: break-word`), so only a word too long for its line breaks inside it. No
  `<wbr>`: a break point inserted in the text splits the name a screen reader reads ("SRQ_ RELEVANT_").
  A calendar event stops at three lines with the whole title in its tooltip, and its icon sits in the
  first line, so one long title cannot push today's week below the first screen.
- **Missions have a way back on the first screen**: `.cc-missions` (`web/mission-links.js`), one link
  per live mission the tab does not already draw as a strip (the Rack draws every one, a crew tab its
  own), on every tab but the archive, with the verbs that start a mission or a brainstorm (labelled
  `Start` when no link is left to label), and the same row, without the verbs, above the Board and
  beside the Calendar's grid, because the app reopens on
  the last view (Cory, 2026-11-04: nothing there said a mission was flying). A formation sharing a mission's
  name reads `<name> crew`, because its tab is not the mission's page, and it opens on that mission's
  own strip, in a Mission rack above Oversight: the tab is named after it, so it is what a person came for.
  Every mission is shown or counted (2026-11-10, after a one-line row hid one under a fade): the
  label reads `Missions · N`; on a pointer's width the chips wrap, each name cut at 20ch with the
  whole of it and its word in the title and the lamp saying which want you, so four take one line at
  1280; on a phone it is one scrolling line with the next chip cut by the edge. On the Calendar the
  missions, the releases, the ship days and the key are a column over the undated items, and the
  month starts under its head, so every week of it is whole on the first screen at 1280x800, a
  sixth week too (Cory, 2026-11-18: with the releases above it, today's fourth week fell below the
  fold). On a phone the page keeps its stacked order: missions, releases, ship days, the month.
- **An agent holding a live mission shows inside it.** A mission whose agent is stopped at a prompt
  reads `waiting for you` and sits in Needs you (Cory, 2026-11-04), one row: the reason, what the
  agent last said, and `open that session`. Only there does the mission's row speak for its agents;
  in Working and on a crew tab the agent has its own row (a strip in Needs you, a Flight row), so
  the mission's row keeps its own word and does not say them again (2026-11-10).
- **A mission's own sessions sit with it** (`.cc-crew`, `.strip.crew`). Its running Wingmen, RIOs
  and walkthroughs are 40px lines under its one lifted row, the name stepped in off an elbow so
  every column keeps its x; in the archive they follow its row, or its name when the row is not
  there. Loose beside it, three strips carrying its name read as three more things (2026-11-04).
- **A mission's formation seats its Strike Lead.** It talks a turn at a time, so between turns
  no session is listed for the seat; Oversight still names it (`.strip.seat`, opens nothing).
- **One word per fact.** The state column says `working`, `waiting for you`, `idle`; the verb that
  ends a live session is `end`, in every place. `land and close` is the mission's: it ships work.
  A row says each fact once: an ended session whose review is still owed reads the review
  (`review blocked`), never `ended` beside an `auditing (blocked)` chip, which read as done and
  stuck at once (2026-11-04).
- **Racks are ordered by who needs you, projects included.** A project holding a waiting session
  is drawn before one that is merely busy, and an empty project draws nothing. The page's focal
  element is whatever waits on the pilot, wherever it lives.
- **Rename in place** (`.strip-rename`): the name becomes an input in its own seat, accent ring,
  nothing around it moving. Enter or blur commits, Escape restores, empty hands the session back
  Claude Code's own title. The new name paints immediately; rebuilding every session record
  takes over a second and a rename that appears to do nothing reads as one that failed.
- **The corner dismisses; it never ends anything.** The session overlay's rightmost control was
  the verb that kills the Claude, and there was no dismiss control at all, so the position every
  interface reserves for "close this window" was wired to "close this session". The corner is a
  drawn ✕ that only closes the view; the destructive verb sits left of the primary and names its
  object (`end session`, `remove record`). The rack's dense gutter keeps the short
  verbs, because it has one column of room and a confirm behind it.
- **Icons are drawn** (`web/icons.js`): one 16px box, one 1.6 stroke, `currentColor`, an
  `aria-label` on the button. Never a unicode glyph, so an icon can sit next to the jet.
  An icon button is 44px wide and a `--control` tall, the glyph centred in it.
- **The page head is one row**: title, the project filter, then the instruments. The filter had a
  row of its own that was empty but for one word at the far right. The command center renders its
  chips into a `filterRoot` the head owns, which is also why refresh survives a failed load.
- **Idle decays in three steps, and the first step is yours.** Under an hour between turns is a
  conversation you are in the middle of (`Needs action`, carries the exchange); under a day is
  `Idle`; beyond that is `Stale`. Distinct from `Needs you`, which is blocked on a prompt.
- **One project at a time.** Maverick is opened on a project; sessions running elsewhere are
  that project's business. No cross-project view, no project filter, and no project heading on
  the command centre, because the bar already names it and every rack carries its own count.
- **Development only.** Every tracker row Maverick shows is a dev row. There is no toggle for
  non-dev items, because there is no reason to look at them here.
- **Formations, not a dock.** A dock covering half the page over live content was the confusing
  part. Sessions group into *formations*, named phonetically (Alpha, Bravo, Charlie), each a tab
  beside the Rack. A formation is one **lead**, the session that orchestrates, and its **flight**,
  one to twenty sessions under it, drawn with the same strips as everywhere else. The active
  formation is in the URL, so one can be pulled into its own window or desktop.
- **A strip moves between racks, and that is the whole of drag and drop.** A controller lifts a
  paper flight strip out of one rack and puts it in another, so the tabs are the racks: drop a
  strip on a formation tab and it joins that flight, drop it on `Rack` and it leaves the
  formation it was in. Inside a formation the lead slot and the flight are two more racks, which
  is promote and demote. One rule, no second gesture. The strip advertises it with the grab
  cursor alone (its row is already six columns dense and has no pixels to spare for a handle);
  what actually announces the move is the *targets* lighting up the moment a strip is in the air.
  A landing zone is an `outline` with an offset, never a ring or padding, so highlighting a rack
  cannot move the page it is drawn on. Every drag also has a click path, on the strip's own
  right-click menu, because a drag is unreachable without a pointer.
- **A rename puts the drag handle down.** A `draggable` ancestor swallows text selection inside
  an input, so `.strip-rename` clears `draggable` on the strip while the name is being typed and
  restores it on commit or Escape. Without this the rename field looks focusable and will not
  select.
- **A slot can be held for a session that does not exist yet.** Starting a claude into a
  formation gives the formation a `pending` entry keyed by the *pty*, because that is the only
  handle that exists before a session id does; it fills itself the moment Claude Code registers
  a session in that terminal, and drops if the pty dies without ever registering. The held slot
  draws as the same strip on the same grid, marked `starting`, for the same reason a slot whose
  session is gone says so rather than vanishing. The callsign (`Alpha 2`) names the *slot* and
  titles its terminal; the session keeps the title Claude Code derives, which says more about
  the work than a position does.
- **A tab's own actions live on the tab.** Right-click a formation to rename or disband it;
  closing one should not need a trip inside it first. Disbanding asks, because the grouping is
  the only thing lost and it is not recoverable.
- **A session opens where it sits, and several can be open at once.** Full screen answers "show
  me this one" and nothing else: it covers the formation, so the moment you type into the lead
  you lose the flight. Inside a formation a strip expands in place instead. The strip stays in
  its rack and gets taller, its line becoming the pane's header, the body below carrying the
  conversation and composer, or the terminal once you take the stick. The open set lives in the
  URL beside `formation`, so a layout survives a reload and can be pulled into its own window.
  Past one open strip the rack becomes two columns, and a *collapsed* strip still spans the full
  row, because it is still a line: only the open ones share. In a column the strip drops its
  `where`, which is the one thing its own pane header repeats. This is every rack's rule, not
  the flight's: two open shells belong side by side for exactly the reason two open sessions do.
- **The lead takes a column once it is open, and the flight becomes the rail beside it.** A
  formation is one session you are driving and several you are watching, so an open lead sits
  left and the flight stands to its right: you type to the one that orchestrates while the rest
  stay in sight. Closed, the lead is a single line and a column of its own is empty deck, so the
  stacked layout stands. Neither column fits the six-column line (it wants 881px), and the cell
  that pays is the **name**: at 919px it was squeezed to 24px and the lead had no title at all.
  So each column drops what it can spare rather than letting the name starve, and a fixed column
  is given the width the thing in it actually is: a 152px slot for a 198px action group put the
  last verb off the page.
- **A window opened to work in must land you in the work.** The pop-out carried the formation but
  no open set, so it arrived on collapsed strips; with the chrome gone there was also nothing left
  to say that a strip expands, and the window had nowhere to type in it at all. Bare opens the
  lead (or the first of the flight) and puts the caret in its field. Re-assert that focus on every
  paint, not once: a repaint detaches and re-appends the pane, which blurs whatever was in it, so
  a one-shot focus survives until the first poll and no longer. Only when nothing else holds
  focus, so it never takes the caret off what you are doing.
- **A window opened onto one formation has already navigated.** `&bare=1` drops the bar, the
  page title, the tab row, the instruments, the rack headings' buttons and the composer's
  keyboard hint, leaving the Oversight and Flight headings, the strips and the panes. Right-click
  a formation tab to open it that way. The class goes on before first paint, not after, or the
  chrome flashes in and then out.
- **A text field is not prose and does not take a measure.** The composer carried the 680px
  reading measure the conversation uses, which left most of a pane empty with the box floating in
  the middle of it. It spans its pane, starts at one line, and grows by measuring `scrollHeight`
  rather than counting rows; reset the height to `auto` first or it only ever ratchets upward as
  you delete.
- **Instructions are furniture once they have been read.** "Drag a strip onto another tab to move
  it" sat at the bottom of every formation forever to teach a gesture that is learned the first
  time it works. The tab titles still say it, where it is wanted at the moment of hesitating.
- **A pane is sized by a drawn bar, and it remembers.** CSS `resize` brings the browser's own
  grip, sits only in the corner, and forgets. The grip is a 9px bar across the bottom edge with
  the terminal refitting as it moves, arrow keys doing the same job for a keyboard, and the
  height kept in `localStorage` per session, because a height is a per-viewer convenience rather
  than something the URL should carry.
- **The transcript is pushed, not polled.** Claude Code appends a line per message block as it
  goes, so the data was always live; what lagged was the page asking every 2.5 seconds. The
  server watches the file and writes events to an `EventSource` as they land: measured, 1-2ms
  from write to delivery. `fs.watch` can miss an event, so a slow interval sits behind it, and a
  stream that will not open falls back to polling, because a pane a couple of seconds behind
  beats a pane showing nothing.
- **The pane header says only what the strip has no column for.** Inline it is one row: take the
  stick, and dismiss. The strip line directly above already carries the name, state, timing,
  place and the three verbs, and a second header repeating them was the defect, not the design.
  Note that `replaceChildren` does not drop nulls the way `el()` does; one painted the word
  "null" into every pane head.
- **A permission question is asked in this interface, not read out of a terminal.** When a
  session stops at a prompt, its open pane reaches for the stick itself and draws the question
  with a button per choice; clicking one writes the digit to the pty. It is a shortcut for the
  keystroke, never a replacement: the terminal stays mounted underneath, so anything the parser
  misses is still answerable there. Four things had to be learned to make it work, all of them
  from measurement rather than reasoning. **The raw stream cannot be searched for the question**:
  a TUI paints it character by character across cursor moves, so "Do you want" never appears
  contiguously in the bytes. Its OSC 99 desktop notification *does*, and is a useful accelerator,
  but only that: the registry reporting `waiting` with `waitingFor: "permission prompt"` is the
  dependable trigger. **The finished question is read off xterm's buffer**, because the emulator
  has already done the work. **Window that buffer by its own length**, not by the cursor (a TUI
  parks it in the input line) and not by `viewportY + rows` (in a short pane `term.rows` is
  smaller than what is still rendered, which cut two of three choices off). And **a terminal needs
  room to be a terminal**: in a 14-row pane Claude Code does not draw the box at all, so the
  question was absent from the buffer rather than merely off-screen. Taking the stick claims a
  minimum height and hands it back on the way out.
- **Every choice is a button, so every choice looks like one.** A ghost with no edge, sitting
  next to the primary, read as prose rather than as something to click. The wording is clipped at
  58 characters with the whole of it in the title, because Claude Code's second option is
  routinely a paragraph carrying two merged choices.
- **The skin has to cover 256-colour, or it does not cover a shell.** The xterm theme owns slots
  0-15 and nothing else; an index above that is drawn from xterm's own stock palette, which no
  theme reaches, so any tool reaching for 256-colour punches straight through. Every index is
  therefore resolved to its real rgb and folded onto one of our sixteen. **Fold by hue, not by
  RGB distance**: nearest-rgb looks reasonable and inverts in light mode, where our `black` slot
  is a light grey, so a saturated orange landed on near-black and a warning stopped looking like
  one. Saturated colour goes by hue and picks the bright slot above ~0.32 luminance so contrast
  inside a hue survives; grey goes by how far it stands off *this pane's* ground, which makes a
  dim grey recede in both themes rather than only in the one it was designed against.
- **Caution is amber; threat is red.** They held the same value in both themes, which is the same
  defect as a keyframe owning a colour: two states, one paint. A session stopped at a prompt
  wants you, and a thing that failed is a different fact, so they cannot look alike. `--caution`
  is now `#8a5a00` light and `#efb254` dark, chosen by measuring against the surfaces it is
  actually drawn on rather than by eye: 5.93:1 and 5.84:1 on the lifted strip, where the red it
  replaced managed only **3.49:1 in dark mode** and was already failing the floor for 11px text.
  The usage meter is the cheapest proof the split was real: 77% of a limit now reads amber while
  100% reads red, and before this they were the same colour, so "getting close" and "you are out"
  were indistinguishable. The terminal's own yellow slot stays on `--warn`, because a terminal's
  yellow is not this interface's needs-you state and should not move when that state does.
- **A shell is a strip like everything else.** Every pty Maverick opened used to exec `claude`,
  so there was nowhere to run `git status` without a Claude in front of it. A shell has no
  registry session behind it, so it is keyed by its pty (`term:<id>`) rather than a session id,
  gets its own quiet rack, and opens straight into its terminal because there is no conversation
  to show. It is closed, never "stopped" or "removed": there is no agent to end and no record to
  keep. Being somewhere you can work is the point; a console you have to leave to run a command
  is a console you will not live in.
- **Selection, copy, paste and find are what make a terminal one you can work in.** xterm gives
  the primitives and none of the bindings. Cmd+C copies a selection and otherwise falls through,
  so Ctrl+C still interrupts. Cmd+V pastes through the pty rather than the page, so the shell
  sees typing. Cmd+F opens a find rail above the screen rather than a box over it, so it never
  covers the output you went looking for; it is an `indexOf` over the buffer plus `select` and
  `scrollToLine`, because the repo vendors xterm's files rather than taking packages and the
  search addon is more than this needs. The selection colour has to be set against the pane,
  since xterm assumes it is painting on black.
- **A terminal wears this interface, and a real emulator is not negotiable.** Claude Code drives
  the alternate screen, addresses the cursor and wants raw keys, so the arrows, Ctrl+C and its
  own permission menus only work through something that speaks the protocol; re-rendering its
  output as components would lose exactly that. What is negotiable is the look. xterm paints
  transparent over the pane's own `--panel`, in JetBrains Mono with a line height you can read, a
  bar cursor in `--accent`, a seam ring and the thin `--cold` scrollbar, with the 16 ANSI slots
  repainted in the instrument palette. That last part is not enough on its own: measured against
  a live pty, Claude Code writes its own colours as **truecolor** (`38;2;r;g;b`), which walks
  straight past any theme, so the handful it hardcodes (its orange is `#d77757`) are substituted
  in the stream on the way to the renderer. Anything not in that table passes through untouched,
  which is the safe direction: an unseen colour keeps its own value rather than becoming a wrong one.
- **The terminal lives inside the session it belongs to.** "Take the stick" mounts it in the
  session's own full-screen view rather than in a panel over the page; detaching leaves the
  session running. A formation holds session ids, not sessions: sessions come and go, the
  grouping outlives them, and a slot whose session is gone says so rather than vanishing.
- **xterm measures its own box**, so every visible pane must be refit and its pty resized on any
  layout change, inside a `requestAnimationFrame` so the new geometry has actually landed.
- **The bar** (52px): the traced jet at 27px in the accent, then the wordmark, then the project
  as a pill carrying its own accent as a dot (a project is identity, not a form field, so it is
  never a native `select`), then the views as a segmented well with a drawn icon beside each
  label and the live one lifted out on `--panel-lifted`, then status, then the instruments.
- **Anything painted on the project's accent computes its own foreground.** A project picks the
  accent, so a fixed `--on-accent` cannot hold: white on Realtime's cyan is 3.2:1. `readableOn()`
  takes whichever of ink or paper contrasts better and sets the token; clearing the project
  palette clears it too.
- **Icons carry `.icon` and inherit `currentColor`** at one 1.5 stroke in a 16px box: board is
  unequal kanban columns, calendar a grid with two hangers, workspace the rack's strips with a
  lamp at each head.
- **The edge between the board and the rail belongs to the grid, not to the rail.** The rail is
  sticky and only as tall as its own content, especially collapsed, while the board beside it
  runs for thousands of pixels; an edge drawn on the rail can never reach the bottom. It is a
  pseudo-element on `.project`, positioned off a `--rail` custom property that the collapsed
  state overrides, so it is full height by construction and moves when the rail narrows.
- **The rail is an edge, not a box.** A background plus a ring plus a shadow made it a card
  floating in a column, which reads worst when it is collapsed to a strip. It carries one thing:
  an inset shadow on the deck side, so the separation fades out instead of stopping dead.
- **The rail speaks in the workspace's shapes.** Its rows carry the same engines and reticles,
  and a tally at the top counts what is waiting, working and parked in those same shapes. The
  tally is the one thing besides the heading that survives the rail collapsing to 36px.
- **A drawn lamp is an `svg`; a plain dot is a `span`.** Records, dock tabs and closed
  formations carry state rather than an engine, so they stay dots and are styled separately.
- **A rail is a surface, not a line.** The sessions rail is sticky and one viewport tall; the
  board beside it runs to 30,000px, so any border on it stops a screen down and reads as broken.
  It is a floating panel instead: its own background, a 1px ring and a soft shadow on the deck
  side, which needs no relationship to the length of what it sits next to.
- **Collapsed means a fixed strip, never a fraction.** A collapsed lane at `0.16fr` grows with
  the window and never gets out of the way; it is 36px. The turned heading gets a `min-height`
  matching the longest label, so a row of collapsed lanes reads as one band and no heading wraps
  inside a short column.
- **A token defined as itself is defined as nothing.** `--ok`, `--warn`, `--gold` and `--info`
  were written `--ok: var(--ok);` in the dark block, so in dark mode they resolved to nothing at
  all and every use of them fell back. Dark now carries its own values, the way the rest of this
  bullet already required.
- **Every colour a surface uses is a token, or light mode inherits the dark one's hard-coded
  darks.** The bar (`--bar`), the lamp's machined metal (`--metal`, `--metal-edge`, `--metal-lip`,
  the `--cold-*` set), the release tile (`--tile`), the stat wells (`--inset`), every lift shadow
  (`--shade`, `--shade-soft`), the deck gradient (`--deck-top`) and the status colours (`--ok`,
  `--warn`, `--gold`, `--info`, `--on-accent`). The light bar is silver, not a lightened dark.
- **Never name a class with a bare generic word.** `.dock` styled the terminal dock *and* every
  card's `dock` button, silently making those buttons sticky, column-flex and blurred, which is
  what knocked their labels out of line with `close`. Style a one-off region by id (`#dock`) and
  keep component classes prefixed (`.strip-*`, `.rack`, `.cc-*`).
- **Conversation** (`.cc-conv`): 680px measure (~73ch). User turns are flat panels with a 2px
  accent right rule; Claude turns a 2px seam left rule; runs of tool calls fold into one mono
  pill; harness injections fold as system events.
- **Buttons**: primary is accent with `0 1px 2px rgba(0,0,0,.4)`, never a coloured halo. Ghost
  actions are lower-case verbs (`dock`, `close`, `stop`, `refresh`). Focus ring is
  `2px solid var(--accent)`.
- **What waits on you is the first thing on the mission page.** The open questions, and the reason
  behind the word, sit in the `#now` slot above The ask, not part way down Progress, and every mission that wants something
  has one: at review that is the walkthroughs left, then the close. The ask is context: a brief
  over 320 characters folds to a few lines, and is read as the markdown it was written in. The
  Strike Lead's conversation shows its last six entries and folds the rest behind one line, and at
  review and after, all of it folds. A milestone merged but not walked reads `to walk`, never `done`
  in hud, and in plain ink: the walk is asked once, in `#now`, one row per milestone with its own
  button, and nowhere else wears its amber.
- **At review the result is the action.** The summary's bullets and the `Fix before merge` bucket
  move into `#now` under the walk and the close; Result keeps the evidence (the files fold under one
  line, the other buckets wait closed, each shows twelve and offers the rest). Findings are marked
  read with a button that then offers `mark unread`, a bucket at once with `mark all N read`, and
  from the keyboard with `j`, `k` and `x`. Progress folds every milestone whose tasks all passed.
- **Before approval the conversation is the question.** An open round of interview questions and
  a plan ready to fly are both server questions (src/questions.ts), so the word, the inbox and the
  notifications agree. `#now` carries a pointer to each: "answer them" lands on the round, "read
  the terms and fire" lands on the gate's own verb. Firing stays under what it costs, in the gate
  and under the ready message, asked twice, and only one confirm is armed at a time. A plan the
  Strike Lead is still fixing waits on the Strike Lead and reads `working`. An ended mission says
  `stopped` or `done`, and nothing on it is amber or live.
- **Amber is a need, red is a failure.** A broken write (the report, the ledger) is `.mv-fail` in
  threat, with what still works and the way on beside it; caution stays for what waits on you.
- **A control is `--control` tall: 30px at a pointer's width, 44px below 840 for a fingertip**, 8px
  from the next (Cory, 2026-11-04: 44 at desktop width came from touch and made every button too
  tall). The scanner measures the box. A linked chip is the pill inside a `.chip-hit` link. Phone order is the word, `#now`, the anchors, the sections, then the brakes.
- **An action's outcome is a toast; a condition is the bar.** `web/toast.js` says what an action
  did in the one polite live region, bottom right (full width on a phone), over the page so
  nothing shifts: four seconds for a line, never past ten, paused on hover, focus or a hidden
  tab; an error stays until closed. The bar's status line is kept for what is still true (the
  stream dropped, the stream is back). A page that cannot open its mission says why in the page,
  with the way back, and draws none of its sections.
- **Motion is the feedback that something landed.** Durations are tokens (`--dur-press` 140,
  `--dur-exit` 150, `--dur-enter` 220, `--dur-land` 280) on `--ease-out`. New task cards,
  timeline lines and chat entries rise 6px into place, the first few 40ms apart; a toast rises
  and leaves the way it came, faster. The one authored moment is a question landing in `#now`:
  it rises from below and its caution ring flares once. Reduced motion keeps the fades and drops
  every movement.

## Browser surfaces

`::selection` accent-dim; caret accent; placeholders in `--ink-faint` (4.9:1 light, 6.4:1 dark), never the browser gray; thin scrollbars in `--cold`; underline offset 2px on
markdown links; `prefers-reduced-motion` silences lamps, panel entrances and meter transitions
(the jet flyby is the one authored moment that stays).

**The flyby is a named exception to MO-6** (no UI animation over 500 ms), decided by Cory on
2026-10-30. The flyby and the loading pass run 1.4 to 2.2 s because a pass shorter than that reads
as a dart, not a jet. They live in `web/fx.css`, which only the workspace links, so no page that
never plays them carries them; on the workspace the motion lint's four MO-6 lines for them are
listed in the audit as accepted, not fixed. Every other effect (missile, flares, impact) holds to
500 ms and stands down under reduced motion. Progress bars and meters move by `transform` on a
`--p` share, never by `width` or `left`.

## Phone width (≤600px)

Top bar wraps; the pill goes full width and drops its bars; the usage panel becomes a fixed
sheet; grids go single column with `minmax(0, 1fr)`; secondary buttons reach 44px.

## The workspace inbox (2026-10-30)

- **A mission is one strip in one group**, named by the mission, its open questions answered in
  lines under it. Needs you is everything that asks the pilot something, a mission at review (its
  walk and its close) and a brainstorm whose proposal waits at the gate included; Ready to review
  is a session that replied and has something to read. Two groups saying "act here" was the
  squint test failing.
- **An idle session says what it is doing**: `asked you` in Needs you, `replied` in Ready to
  review, never a bare `idle` in a group that implies otherwise.
- **What an action did is a toast, and a failure names the action** (`failed` in web/toast.js);
  the bar keeps only what is still true. What leaves (a toast, the ask, the session overlay, the
  usage panel) goes through `leave`, on `--dur-exit`.
- **The repaint waits for typing**: every ten seconds the racks are rebuilt, so a field being
  typed in holds the clock, and arriving is decided by key, so only a strip new since the last
  paint rises in.
- **A menu is modal**: a scrim takes the outside click, the keyboard lands on its first row,
  Escape gives the focus back. Every menu opens through one `openMenu`.
- **The session list failing is not the page failing**: a red line with `try again`, and the
  missions and brainstorms still draw, so a question stays answerable.
- **`--control` sits on the shared base** (`button`, `.button-link`,
  `summary`, `select`, text inputs), so a control nobody sized still clears the floor.

## The walkthrough (2026-10-31)

- **Every milestone's walkthrough starts as one template** (`web/walkthrough-template.html`),
  placed by Maverick into the milestone's worktree with its key set; the session fills in the
  cases and never touches the script or the styles. Four pillars in a fixed order: journeys
  across the stack, look and feel (390 and 1280, light and dark), at scale (a seed command of
  invented data and its clear), and before and after (a dry run's output, side by side). A pillar
  with nothing to walk says why; it is never dropped.
- **A verdict is one of five, one colour each, set once** (`--vc`): pass green, fail red, blocked
  red and dashed, partial info, later soft ink. Amber stays needs-you.
- **The verdicts are a radio group**: one Tab stop per case, arrows move and choose, pressing the
  chosen one again clears it. The note travels with the verdict to the mission's record, so a
  browser that never opened the document is filled from the record, notes included.
- **Hosted, the document is as tall as itself** (the console sizes the frame to the body), so the
  page has one scroll, and the console's count heading is what stays in view.

## Workflow templates (2026-11-09)

Cory's picks from `.ui-design/mockups/workflow-templates-round-1.html`: cells 22, 28, 34 and 39,
with the template page's flow drawn per `.ui-design/mockups/workflow-editor-round-1.html` picks 1,
7 and 11 (M33).

- **The template card is new, and lives only inside `ask()`** (its `choices` option in
  `web/app.js`, styled as `.ask-choice` in `web/style.css`). One card per row under the line you
  type: the name, the one-line description, and for an unverified template one mono line,
  "unverified: stays on its mission branch". The chosen card is lifted onto `--panel` with a 2px
  accent ring and no radio dot (22 over 21's dot). It is still a radio group to the keyboard and
  to a screen reader: one Tab stop, arrows move and choose, `aria-checked`. A broken project
  template is a disabled card with the validator's message in mono `--threat`, and cannot be
  chosen. Every other `ask()` dialog is unchanged.
- **The status strip is new, in the rail** (`.mv-flight` in `web/mission.css`), between the status
  word and the anchors, both reused as they are: every stage the mission's template runs, top to
  bottom, each done, now or next, with a count on Build and Review ("2 of 3"). At 390 it sits under
  the status word, above the content, as the rail's `display: contents` orders it.
- **The template line reuses `.mv-ask-meta`** under the mission's title: "runs light · unverified:
  stays on its mission branch", or "runs mission". The template's name is the link, to the
  template page with the mission's pinned copy.
- **The template page is new and read-only** (`web/workflow.html`): crumb, name, description, the
  unverified sentence when it applies (naming only what that template leaves out), where it comes
  from (built-in or the project's file), then the flow and its legend. The flow runs left to right
  with wires (1), each for-each a box whose tasks splay and rejoin (7), each stage a card step with
  ports (11). It takes the mission page's bar and theme. At 390 the flow scrolls sideways inside
  its own frame and the page does not. An unknown id or a broken template says so on the page,
  with the message.
- **A left-out stage is never drawn, not even as a ghost** (28 and 39 over 29 and 40), so a Light
  mission's strip and page are shorter. That a template is unverified is said in words, in the
  same plain voice in all four places, and no colour carries it.

## Asks (2026-11-06)

- **A question is answered where it is asked.** The Strike Lead's open round is a card in `#now`:
  the question as its heading, its context, the options, own words, send. Nothing on the page
  points at it instead, and the thread's message says only that the question is at the top. The
  inbox's "answer it" and the lamp land on the card with its first control focused.
- **A jump is dressed as a link** (`button.lead-link`). The primary commits something.
- **Evidence is one press away, with the way back** (`web/show-me.js`): the conversation opens, the
  message is marked in the caution colour until the way back is taken, and the back button sits bottom
  left, clear of the toasts, with room under the page's end while it is up.
- **A picked option is ringed, not filled.** Filled is the primary's dress, and send is the one primary.
- **Names (Cory, 2026-11-09):** the rail's first anchor is "The brief", so it is not read as the Strike Lead's
  question; the summary at review is "What you must read", in the voice the page speaks in.
- **A fixed send-back is history (2026-11-09).** Maverick's "cannot be flown" message carries where it
  stands beside its name: `not fixed yet` in threat while the plan still fails, `checked again below`
  once a later one replaced it or the mission ended, `fixed` in hud once the plan passes, folded to one line. Cory read an
  old list of problems over the Fire button as Maverick offering to fire a plan that could not fly.
- **A table's label column has a cap.** The preflight's name column is `fit-content(22ch)`: one long
  name wraps in its cell instead of pushing every detail out and leaving a gap after each short one.
  It wraps at its spaces only: each word may be an identifier read by its exact spelling, so a word
  is never split (`MAVERICK_STAGING_DEPL` / `OY_TOKEN`, 2026-11-10), and the longest word is the
  column's floor.
- **Writing to an agent says which one.** The Strike Lead's box is headed "To the Strike Lead"; a
  Wingman's or RIO's screen is headed as that agent's and says what is typed goes to it, with the way
  to the Strike Lead beside it. The way to the box is one press from the rail (`#lead`) and from a
  blocked task's question (`#lead-<task>`, the task named in an empty box), and it lands as a
  show-me trip with the way back.

## Entity peek (2026-12-15)

- **A reference to work is a chip that still reads as its text** (`.peek` in `web/style.css`): a
  `#71`, a GitHub link, a backticked branch or worktree, a bold checklist title keeps its own dress
  (code stays code, bold stays bold) and gains a dotted `--accent` underline and an `--accent-dim`
  wash on hover. Only what the server says is real becomes one; a candidate stays plain text until
  it answers, so nothing turns into a chip and back. Code blocks are never touched. One chip never
  holds another. Pages opt in through `enablePeek()` (web/entity-peek.js); today the session chat
  and the mission page.
- **A chip inside a sentence is exempt from the control floor (Cory, 2026-12-15).** WCAG 2.5.8's
  inline exception: a reference is a word in a line of prose, and a 28px or 36px box would overlap
  the lines around it. It is held to 24px instead (3px of padding, given back as negative margin so
  the words around it do not move). ui-check's `target-size`, `target-press` and `target-stolen` on
  `.peek` spans in prose are listed as accepted, the way the flyby's MO-6 lines are. A chip that is
  not inside a sentence gets no such pass.
- **Hover or keyboard focus shows the card** (`.peek-card`, `role="tooltip"`, the chip's
  `aria-describedby` while it is up): kind, title, state in mono, who is on it now with a `--hud`
  dot, the last activity, the estimate or "No estimate: no mission plan covers it.", and a foot
  that says a press opens the breakdown. 250 ms of hover intent; it follows its chip on scroll, and goes when the chip leaves the screen or on Escape. A
  touch never opens it; a tap goes straight to the breakdown.
- **A press opens the breakdown in the ask box**, widened to 640px with its own scroll (`.ask.peek-modal`):
  the head (kind, title, state, "open on GitHub"), then On it now, Estimate (with the numbers it was
  built from), Where it stands (a `dl` with a `fit-content(14ch)` label column), History (newest
  first, each session linked (a live one opens full screen through `?session=<strip key>`), or its resume command in mono when Maverick has nowhere to open it),
  and Could not read in `--threat` mono when gh or git failed. Escape, the backdrop and `close`
  shut it; the page behind is inert and focus goes back to the chip. A modifier-click on a GitHub
  link still goes to GitHub.
