/**
 * The entity index and the estimate, without a server. The index is a cache of what transcripts,
 * session records and mission records already say, so the tests that matter are: it keeps what was
 * written and reads each transcript forward, never twice; deleting it and reading again gives the
 * same history; the records' part is rebuilt, never left stale; and what a key means is decided
 * when it is read, by a catalog where two repos can hold the same number or branch name.
 * The estimate is the briefing's own arithmetic over what is left, and nothing without a plan.
 */
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

// No finished missions to measure, so the estimate runs on the fixed default per chain link.
const scratch = mkdtempSync(join(tmpdir(), "mv-entities-"));
process.env.SESSION_CONSOLE_SESSIONS = join(scratch, "sessions");
mkdirSync(process.env.SESSION_CONSOLE_SESSIONS, { recursive: true });
after(() => rmSync(scratch, { recursive: true, force: true }));

const { branchKey, commandRefs, ghFieldKey, ghKey, itemKey, refsIn, tokenKey, worktreeKey } = await import("../web/entity-refs.js");
const { emptyIndex, readIndex, recordTouches, refreshIndex, scanTranscript, touchesOf } = await import("../src/entities.ts");
const { addEntity, coveringMission, emptyCatalog, entityOf, estimateFor, keysFor } = await import("../src/entity-facts.ts");
const { transcriptSlug } = await import("../src/transcript.ts");
const { DEFAULT_LINK_MINUTES } = await import("../src/missions.ts");
type Catalog = import("../src/entity-facts.ts").Catalog;
type EntityIndex = import("../src/entities.ts").EntityIndex;
type Mission = import("../src/missions.ts").Mission;
type Project = import("../src/projects.ts").Project;

const HARBOR: Project = { id: "harbor", name: "Harbor", path: "/work/harbor", trackers: [] };
const TIDES = "/work/harbor/.claude/worktrees/tides";

const ITEM = "Tide table on the dock page";

/** What Harbor holds: PR 7 on feat/tides, issue 9, the tides worktree, one item. */
const catalog = (): Catalog => {
  const cat = { ...emptyCatalog(), repos: [{ label: "root", path: HARBOR.path, base: "main" }], checkouts: [{ repo: "root", path: HARBOR.path, branch: "main" }, { repo: "root", path: TIDES, branch: "feat/tides" }] };
  const gh = (number: number, kind: "pr" | "issue", headRefName?: string) => addEntity(cat, { key: ghKey(number, "o/harbor"), kind, repo: "root", gh: { number, kind, title: "Tides", state: "OPEN", url: `https://github.com/o/harbor/pull/${number}`, headRefName } });
  gh(7, "pr", "feat/tides");
  gh(9, "issue");
  for (const name of ["feat/tides", "mission/tides"]) addEntity(cat, { key: branchKey(name, "root"), kind: "branch", repo: "root", name, ref: name });
  addEntity(cat, { key: worktreeKey(TIDES), kind: "worktree", repo: "root", path: TIDES, branch: "feat/tides" });
  addEntity(cat, { key: itemKey(ITEM), kind: "item", tracker: 0, column: "🔥 Priority", item: { title: `**${ITEM}**`, fields: { mission: "tides", milestone: "2" } } as never });
  return cat;
};

/** The sessions behind one key, as a peek reads them: what it names, every key that stands for it, their touches. */
const historyOf = (index: EntityIndex, key: string, cat = catalog()) => {
  const entity = entityOf(cat, HARBOR, key);
  return entity ? touchesOf(index, "harbor", keysFor(cat, HARBOR, index, [entity], 1)) : [];
};

const line = (o: object) => `${JSON.stringify(o)}\n`;
const say = (t: string, role: "user" | "assistant", content: unknown, cwd = HARBOR.path, gitBranch = "main") =>
  line({ parentUuid: null, message: { role, content }, type: role, timestamp: t, cwd, sessionId: "s1", gitBranch });

const TRANSCRIPT = [
  say("2026-12-01T10:00:00.000Z", "user", "Where is #7 at, and is #3 anything? See **Tide table on the dock page**."),
  say("2026-12-01T10:01:00.000Z", "assistant", [{ type: "text", text: "Working on `feat/tides` in `.claude/worktrees/tides`.\n\n```\n#9 in a code block is not a reference\n```" }]),
  // A tool result: harness text in the user's seat, never read.
  line({ parentUuid: "x", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "see #9" }] }, type: "user", timestamp: "2026-12-01T10:01:30.000Z", cwd: HARBOR.path, sessionId: "s1" }),
  say("2026-12-01T10:02:00.000Z", "assistant", [{ type: "tool_use", name: "Bash", input: { command: "gh pr checks 7" } }], TIDES, "feat/tides"),
  line({ type: "ai-title", aiTitle: "Tides on the dock", sessionId: "s1" }),
  line({ type: "pr-link", sessionId: "s1", prNumber: 7, prUrl: "https://github.com/o/harbor/pull/7", prRepository: "o/harbor", timestamp: "2026-12-01T10:03:00.000Z" }),
  // The same session opened another repo's #7, which is not Harbor's.
  line({ type: "pr-link", sessionId: "s1", prNumber: 7, prUrl: "https://github.com/o/other/pull/7", prRepository: "o/other", timestamp: "2026-12-01T10:04:00.000Z" }),
].join("");

const projectsDir = join(scratch, "projects");
const transcriptDir = join(projectsDir, transcriptSlug(HARBOR.path));
mkdirSync(transcriptDir, { recursive: true });
const transcript = join(transcriptDir, "s1.jsonl");

test("references are read by shape: numbers, GitHub links, backticked tokens, bold titles; never fenced code", () => {
  assert.deepEqual(refsIn("See #7, https://github.com/o/r/pull/12 and `feat/x` in `/w/.claude/worktrees/a/`, **Tide table**.\n```\n#99 `nope`\n```\nnot a#5 or &#6"), [
    "gh:7", "gh:o/r#12", "branch:feat/x", "worktree:/w/.claude/worktrees/a", "item:Tide table",
  ]);
  assert.deepEqual(commandRefs("gh pr view 71 && gh issue comment 9 -R O/Other --body x && gh pr list"), ["gh:71", "gh:o/other#9"]);
  assert.deepEqual(["#7", "7", "https://github.com/o/r/pull/7", "a merge sha"].map(ghFieldKey), ["gh:7", "gh:7", "gh:o/r#7", null]);
  assert.equal(tokenKey("has a space"), null);
});

test("a transcript says how each session touched what it names, and is read to the last whole line and no further", async () => {
  writeFileSync(transcript, `${TRANSCRIPT}{"parentUuid":"half a li`, "utf8");
  const index = emptyIndex();
  const offset = await scanTranscript(index, transcript, 0, [HARBOR]);
  assert.equal(offset, Buffer.byteLength(TRANSCRIPT), "the half-written last line is left for the next read");
  assert.deepEqual(historyOf(index, "gh:7"), [{ session: "s1", first: "2026-12-01T10:00:00.000Z", last: "2026-12-01T10:03:00.000Z", n: 3, worked: true, via: "transcript", title: "Tides on the dock", label: undefined, mission: undefined }]);
  assert.equal(historyOf(index, itemKey(ITEM))[0].worked, false, "named, not worked on");
  assert.equal(historyOf(index, worktreeKey(TIDES))[0].worked, true, "a session that ran in it worked on it");
  assert.equal(historyOf(index, "branch:feat/tides")[0].worked, true, "and on the branch it stood on");
  assert.deepEqual(historyOf(index, "gh:9"), [], "a #9 in a fence or a tool result is not a reference");
  assert.deepEqual(historyOf(index, "gh:3"), [], "a #3 that names nothing has no history");

  // Read again from where it stopped: the finished line counts once, and nothing before it twice.
  appendFileSync(transcript, `ne","type":"user"}\n${say("2026-12-02T09:00:00.000Z", "user", "and #7 again")}`);
  const next = await scanTranscript(index, transcript, offset, [HARBOR]);
  assert.equal(next, readFileSync(transcript).length);
  assert.equal(historyOf(index, "gh:7")[0].n, 4);
  assert.equal(historyOf(index, "gh:7")[0].last, "2026-12-02T09:00:00.000Z");
});

const RECORDS = [{ id: "rec-1", role: "develop" as const, loop: "tides on the dock", status: "closed" as const, started: "2026-11-30T08:00:00.000Z", ended: "2026-11-30T09:00:00.000Z", project: "harbor", worktree: TIDES, pr: "https://github.com/o/harbor/pull/7" }];

const mission = (over: Partial<Mission> = {}): Mission => ({
  id: "tides", project: "harbor", name: "Tides", brief: "tides", status: "flying", created: "2026-12-01T00:00:00.000Z", plan: "p.md", trackerIndex: 0, land: "merge",
  repos: [{ label: "root", path: HARBOR.path, base: "main", branch: "mission/tides", integration: "/work/harbor/.claude/worktrees/tides-integration-root", land: "merge" }],
  milestones: [
    { n: 1, title: "Read the tides", done: "read", merged: "2026-12-01T05:00:00.000Z", tasks: [{ id: "m1-t1", title: "Fetch", intent: "", status: "passed", attempts: 1, repo: "root" }] },
    { n: 2, title: "Show the tides", done: "shown", tasks: [
      { id: "m2-t1", title: "Table", intent: "", status: "passed", attempts: 1, repo: "root" },
      { id: "m2-t2", title: "Tide table on the dock page", intent: "", status: "flying", attempts: 1, repo: "root", branch: "feat/tides", worktree: TIDES, sessionId: "wing-1", started: "2026-12-01T06:00:00.000Z" },
      { id: "m2-t3", title: "Legend", intent: "", status: "pending", attempts: 0, repo: "root", needs: ["m2-t2"] },
    ] },
  ],
  ...over,
});

test("deleting the index and reading again builds the same history", async () => {
  const file = join(scratch, "entities.json");
  const input = { file, projectsDir, projects: [HARBOR], records: RECORDS, missions: [mission()] };
  const first = await refreshIndex(input, await readIndex(file));
  assert.deepEqual(await readIndex(file), first, "what was written is what was built");
  rmSync(file);
  const again = await refreshIndex(input, await readIndex(file));
  assert.deepEqual(again, first);
  // And a second refresh over an unchanged world changes nothing.
  assert.deepEqual(await refreshIndex(input, structuredClone(again)), first);
});

test("the records' part is rebuilt whole, so a touch whose record went away goes with it", () => {
  const index = emptyIndex();
  recordTouches(index, [HARBOR], RECORDS, [mission()]);
  assert.deepEqual(historyOf(index, "gh:7").map((t) => [t.session, t.via, t.label]), [["record:rec-1", "record", "tides on the dock"]]);
  assert.deepEqual(historyOf(index, "branch:feat/tides").map((t) => [t.session, t.via, t.label, t.mission]), [["wing-1", "mission", "Tides · Tide table on the dock page", "tides"]]);
  recordTouches(index, [HARBOR], [], []);
  assert.deepEqual(index.entities.harbor, {});
});

test("a mention made before its pull request could be listed counts once it can", () => {
  const index = emptyIndex();
  index.entities.harbor = { "gh:12": { s1: { first: "a", last: "b", n: 1, worked: false, via: "transcript" } } };
  const cat = catalog();
  assert.deepEqual(historyOf(index, "gh:12", cat), []);
  const later = catalog();
  addEntity(later, { key: ghKey(12, "o/harbor"), kind: "pr", repo: "root", gh: { number: 12, kind: "pr", title: "New", state: "OPEN", url: "https://github.com/o/harbor/pull/12" } });
  assert.equal(historyOf(index, "gh:12", later).length, 1);
});

test("a worktree is named by its path from the project too, and a missing one is nothing", () => {
  assert.equal(entityOf(catalog(), HARBOR, "worktree:.claude/worktrees/tides")?.key, worktreeKey(TIDES));
  assert.equal(entityOf(catalog(), HARBOR, "worktree:.claude/worktrees/gone"), null);
});

test("what two repos both have is named only with its repo: a number, a link, a mission's branch", () => {
  const cat = catalog();
  assert.equal(entityOf(cat, HARBOR, "gh:7")?.key, "gh:o/harbor#7");
  assert.equal(entityOf(cat, HARBOR, "gh:o/other#7"), null, "a link to a repo that is not this project's");
  addEntity(cat, { key: ghKey(7, "o/docs"), kind: "pr", repo: "docs", gh: { number: 7, kind: "pr", title: "Docs", state: "OPEN", url: "https://github.com/o/docs/pull/7" } });
  addEntity(cat, { key: branchKey("mission/tides", "docs"), kind: "branch", repo: "docs", name: "mission/tides", ref: "mission/tides" });
  assert.equal(entityOf(cat, HARBOR, "gh:7"), null);
  assert.equal(entityOf(cat, HARBOR, "gh:o/docs#7")?.key, "gh:o/docs#7");
  assert.equal(entityOf(cat, HARBOR, "branch:mission/tides"), null);
  assert.equal(entityOf(cat, HARBOR, branchKey("mission/tides", "docs"))?.key, "branch:docs#mission/tides");
  // A session that stood on the branch in one repo is that repo's history, not the other's.
  cat.checkouts.push({ repo: "docs", path: "/work/harbor/docs", branch: "mission/tides" });
  const index = emptyIndex();
  index.entities.harbor = { "checkout:mission/tides@/work/harbor/docs/guide": { s1: { first: "a", last: "b", n: 1, worked: true, via: "transcript" } } };
  assert.equal(historyOf(index, branchKey("mission/tides", "docs"), cat).length, 1);
  assert.equal(historyOf(index, branchKey("mission/tides", "root"), cat).length, 0);
});

test("the estimate is what is left on the plan, the briefing's way; without a plan there is none", async () => {
  const cat = catalog();
  const of = (key: string) => entityOf(cat, HARBOR, key)!;
  const whole = coveringMission([mission()], of("branch:mission/tides"));
  assert.equal(whole?.task, undefined);
  // Milestone 1 merged, m2-t1 passed: m2-t2 then m2-t3 is a chain of two.
  assert.deepEqual(await estimateFor(whole!), {
    mission: { id: "tides", name: "Tides", status: "flying" },
    minutes: 2 * DEFAULT_LINK_MINUTES,
    tasksLeft: 2,
    basis: { measured: false, linkMinutes: DEFAULT_LINK_MINUTES },
  });

  // A PR, its head branch, its worktree and the item all land on the one task.
  for (const key of ["gh:o/harbor#7", "branch:feat/tides", `worktree:${TIDES}`, "item:Tide table on the dock page"]) {
    const covered = coveringMission([mission()], of(key));
    assert.equal(covered?.task?.id, "m2-t2", key);
    const est = await estimateFor(covered!);
    assert.equal(est.tasksLeft, 1, key);
    assert.equal(est.minutes, DEFAULT_LINK_MINUTES, key);
  }

  const done = mission({ status: "review", milestones: mission().milestones.map((m) => ({ ...m, merged: "x" })) });
  assert.deepEqual(await estimateFor(coveringMission([done], of("branch:mission/tides"))!).then((e) => [e.minutes, e.tasksLeft]), [0, 0]);
  assert.equal(coveringMission([mission({ status: "closed" })], of("gh:7")), undefined, "an ended mission covers nothing");
  assert.equal(coveringMission([], of("gh:7")), undefined, "no plan, no estimate");
});
