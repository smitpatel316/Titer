/// <reference types="node" />
// Sweep 146 pins (gate scripts + test infra): window fd4c2e1f..ce7d2c66.
//   node --import tsx tests/sweep146/test-infra.ts
//
// 1. review-ledger (seq 928) fail-open: only the "summarize"
//    auto-generated marker was excluded, so CodeRabbit's walkthrough
//    comment, a processing acknowledgement, or even an empty bot
//    comment counted as a landed review and waived the adversarial
//    lane. A short refusal submitted as a review also counted.
// 2. coverage-diff substring vouching: "my-graph.ts" pinned graph.ts
//    and "src/lib/backup-session" pinned src/lib/backup.ts, dropping
//    unpinned surface from the report.
// 3. sweep146 wiring (all lane pins + #441's backup-generation).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain .mjs script, no types
import { classifyReview } from "../../scripts/review-ledger.mjs";
// @ts-expect-error plain .mjs script, no types
import { findUnpinned } from "../../scripts/coverage-diff.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

const bot = (body: string) => ({ user: { login: "coderabbitai[bot]" }, body });
const human = (body: string) => ({ user: { login: "smitpatel316" }, body });
const trigger = human("@coderabbitai review");

test("walkthrough comment alone is not a landed review", () => {
  const s = classifyReview({
    comments: [trigger, bot("<!-- This is an auto-generated comment: walkthrough by coderabbit.ai -->\n## Walkthrough")],
    reviews: [],
  });
  assert.equal(s.outcome, "pending");
  assert.equal(s.adversarialRequired, true);
});

test("processing acknowledgement / empty bot comment is not landed", () => {
  for (const body of ["Currently processing new changes in this PR.", ""]) {
    const s = classifyReview({ comments: [trigger, bot(body)], reviews: [] });
    assert.equal(s.adversarialRequired, true, JSON.stringify(body));
  }
});

test("refusal plus walkthrough stays refused", () => {
  const s = classifyReview({
    comments: [trigger, bot("Rate limit exceeded."), bot("<!-- auto-generated comment: walkthrough -->")],
    reviews: [],
  });
  assert.equal(s.outcome, "refused");
  assert.equal(s.adversarialRequired, true);
});

test("short refusal as a review is not landed; empty/long reviews are", () => {
  const refused = classifyReview({ comments: [trigger], reviews: [bot("Rate limit exceeded.")] });
  assert.equal(refused.adversarialRequired, true);
  const inline = classifyReview({ comments: [trigger], reviews: [bot("")] });
  assert.equal(inline.outcome, "landed");
  const long = classifyReview({
    comments: [trigger],
    reviews: [bot(`Actionable comments posted: 1\n${"quota handling reviewed. ".repeat(60)}`)],
  });
  assert.equal(long.outcome, "landed");
});

test("trigger is case-insensitive and word-bounded", () => {
  assert.equal(classifyReview({ comments: [human("@CodeRabbitAI review")], reviews: [] }).triggerFired, true);
  assert.equal(classifyReview({ comments: [human("@coderabbitai reviews are great")], reviews: [] }).triggerFired, false);
  assert.equal(classifyReview({ comments: [human("the @coderabbitai review-ledger script")], reviews: [] }).triggerFired, false);
});

test("coverage-diff: glued mentions do not vouch for a changed file", () => {
  assert.deepEqual(
    findUnpinned(["src/views/graph.ts"], ['readFileSync("src/views/my-graph.ts")']),
    ["src/views/graph.ts"],
  );
  assert.deepEqual(
    findUnpinned(["src/lib/backup.ts"], ['import { x } from "../../src/lib/backup-session";']),
    ["src/lib/backup.ts"],
  );
  // Real references still pin: module import, stem import, Rust path.
  assert.deepEqual(findUnpinned(["src/lib/backup.ts"], ['from "../../src/lib/backup"']), []);
  assert.deepEqual(findUnpinned(["src/views/graphs/legend.ts"], ['from "./legend"']), []);
  assert.deepEqual(
    findUnpinned(["src-tauri/src/backup.rs", "src-tauri/src/never-pinned.rs"], ["readFileSync('src-tauri/src/backup.rs')"]),
    ["src-tauri/src/never-pinned.rs"],
  );
});

test("sweep146 suite is wired into test chain, scoped gate, dirScripts", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const pin of ["backup-generation", "backup-rust", "flow-formats", "plugins-release", "telemetry-caps", "test-infra"])
    assert.ok(pkg.scripts["test:sweep146"]?.includes(`tests/sweep146/${pin}.ts`), `test:sweep146 runs ${pin}`);
  assert.ok(pkg.scripts.test.includes("npm run test:sweep144 && npm run test:sweep146 &&"), "main chain after sweep144");
  assert.ok(read("scripts/scoped-gate.mjs").includes('["sweep146", [npm, "run", "test:sweep146"]]'), "scoped-gate leg");
  assert.ok(read("tests/checks.ts").includes('sweep146: "test:sweep146"'), "checks dirScripts");
});

console.log(`sweep146 test-infra: ${passed} passed`);
