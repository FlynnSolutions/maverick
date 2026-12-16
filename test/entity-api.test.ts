/**
 * The peek over HTTP against a real server on the invented Harbor project, with a `gh` that
 * answers for one pull request and one issue and writes down every time it is run. What is
 * proved: only references that name real work resolve, the card is built without running gh,
 * the breakdown adds what gh and git say, and the history comes from a transcript and the index
 * the server keeps in its console home.
 */
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { transcriptSlug } from "../src/transcript.ts";
import { until } from "./fixtures.ts";
import { startHarbor, type Harbor } from "./harbor.ts";

const PR = { number: 7, title: "Tide table on the dock page", state: "OPEN", url: "https://github.com/o/harbor/pull/7", updatedAt: "2026-12-01T00:00:00Z", isDraft: false, headRefName: "feat/tides" };
const DETAIL = { ...PR, baseRefName: "main", mergeable: "MERGEABLE", reviewDecision: "REVIEW_REQUIRED", additions: 40, deletions: 2, changedFiles: 3, author: { login: "pilot" },
  statusCheckRollup: [{ name: "test", conclusion: "SUCCESS" }, { name: "lint", conclusion: "FAILURE" }, { name: "page", status: "IN_PROGRESS" }] };
const ISSUE = { number: 9, title: "Tides are an hour off in winter", state: "OPEN", url: "https://github.com/o/harbor/issues/9", updatedAt: "2026-12-02T00:00:00Z" };

const SESSION = "5e5510a0-0000-4000-8000-000000000001";

let harbor: Harbor;
let ghLog = "";
let index = "";
before(async () => {
  harbor = await startHarbor({
    prepare: ({ home, repo, bin, git }) => {
      ghLog = join(bin, "gh-calls");
      index = join(home, ".claude", "session-console", "entities.json");
      writeFileSync(join(bin, "gh"), `#!/bin/sh
echo "$*" >> "${ghLog}"
case "$1 $2" in
  "pr list") echo '${JSON.stringify([PR])}' ;;
  "issue list") echo '${JSON.stringify([ISSUE])}' ;;
  "pr view") echo '${JSON.stringify(DETAIL)}' ;;
  *) echo "unexpected gh $*" >&2; exit 1 ;;
esac
`, "utf8");
      chmodSync(join(bin, "gh"), 0o755);
      git("branch", "feat/tides");
      const dir = join(home, ".claude", "projects", transcriptSlug(repo));
      mkdirSync(dir, { recursive: true });
      const say = (t: string, role: string, content: unknown) => JSON.stringify({ parentUuid: null, message: { role, content }, type: role, timestamp: t, cwd: repo, sessionId: SESSION, gitBranch: "feat/tides" });
      writeFileSync(join(dir, `${SESSION}.jsonl`), [
        say("2026-12-01T10:00:00.000Z", "user", "Where is #7 at?"),
        say("2026-12-01T10:01:00.000Z", "assistant", [{ type: "text", text: "On `feat/tides`; #9 is the bug behind it." }]),
        JSON.stringify({ type: "ai-title", aiTitle: "Tides on the dock", sessionId: SESSION }),
      ].join("\n") + "\n", "utf8");
    },
  });
});
after(async () => { await harbor.stop(); });

const call = async (path: string, init?: RequestInit): Promise<{ status: number; json: any }> => {
  const res = await fetch(`${harbor.url}${path}`, init);
  return { status: res.status, json: await res.json() };
};
const resolve = (refs: string[]) => call("/api/entity/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "harbor", refs }) });
const card = (ref: string, full = false) => call(`/api/entity?project=harbor&ref=${encodeURIComponent(ref)}${full ? "&full=1" : ""}`);

test("only references that name real work resolve; the default branch and a stray #3 stay text", async () => {
  const { status, json } = await resolve(["gh:7", "gh:9", "gh:3", "gh:o/other#7", "branch:feat/tides", "branch:main", "branch:src/git.ts", "item:Tide table on the dock page", "item:Not on the board", "worktree:.claude/worktrees/none"]);
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual(json, {
    "gh:7": { key: "gh:o/harbor#7", kind: "pr" },
    "gh:9": { key: "gh:o/harbor#9", kind: "issue" },
    "branch:feat/tides": { key: "branch:root#feat/tides", kind: "branch" },
    "item:Tide table on the dock page": { key: "item:Tide table on the dock page", kind: "item" },
  });
});

test("the card comes from the index and runs no gh; the history is the transcript's session", async () => {
  // The server reads every transcript once at boot; the card says so until it has.
  await until(() => existsSync(index), 10_000);
  for (const start = Date.now(); (await card("gh:o/harbor#7")).json.indexing; await new Promise((r) => setTimeout(r, 50))) {
    if (Date.now() - start > 10_000) throw new Error("the index never finished its first read");
  }
  const before = readFileSync(ghLog, "utf8");
  const started = performance.now();
  const { status, json } = await card("gh:o/harbor#7");
  const took = performance.now() - started;
  assert.equal(status, 200);
  assert.equal(readFileSync(ghLog, "utf8"), before, "a card never runs gh");
  assert.ok(took < 150, `the card took ${Math.round(took)} ms`);
  assert.equal(json.sessions, 1);
  assert.equal(json.title, "#7 Tide table on the dock page");
  assert.equal(json.state, "open");
  assert.deepEqual(json.last, { at: "2026-12-01T10:01:00.000Z", who: "Tides on the dock" });
  assert.equal(json.estimate, null, "no mission plan covers it");
  assert.deepEqual(json.now, [], "nobody is on it");
});

test("the breakdown adds gh's checks and review, and lists the session with how to resume it", async () => {
  const { status, json } = await card("gh:o/harbor#7", true);
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual(json.detail.pr.checks, { passed: 1, failed: 1, pending: 1 });
  assert.deepEqual(json.detail.pr.failing, ["lint"]);
  assert.equal(json.detail.pr.reviewDecision, "REVIEW_REQUIRED");
  // Not live and not a mission's, so the way back to it is the command that resumes it.
  assert.deepEqual(json.history.map((h: any) => [h.title, h.worked, h.href, h.resume]), [["Tides on the dock", true, undefined, `claude --resume ${SESSION}`]]);
  assert.deepEqual(json.errors, []);
});

test("a branch's breakdown is git's: how far it moved from the default branch", async () => {
  harbor.git("checkout", "-q", "feat/tides");
  harbor.git("commit", "-q", "--allow-empty", "-m", "tides: the table");
  harbor.git("checkout", "-q", "main");
  const { json } = await card("branch:feat/tides", true);
  assert.equal(json.detail.base, "main");
  assert.equal(json.detail.ahead, 1);
  assert.equal(json.detail.behind, 0);
  assert.equal(json.detail.lastCommit.subject, "tides: the table");
  assert.ok(json.history.some((h: any) => h.title === "Tides on the dock"), "the session ran on the branch");
});

test("an item's breakdown is its tracker entry", async () => {
  const { json } = await card("item:Tide table on the dock page", true);
  assert.equal(json.kind, "item");
  assert.match(json.state, /^open · Priority$/);
  assert.equal(json.detail.item.tracker, "CHECKLIST");
  assert.match(json.detail.item.description, /next two tides/);
});

test("a reference that names nothing is a 404 that says so", async () => {
  const { status, json } = await card("gh:o/harbor#3");
  assert.equal(status, 404);
  assert.deepEqual(json, { error: "nothing in Harbor is gh:o/harbor#3" });
});
