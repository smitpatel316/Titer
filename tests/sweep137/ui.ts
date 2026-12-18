/// <reference types="node" />
// Sweep 137 lane pins (UI): cycle-137 wiring (test:sweep137 script,
// npm-test chain, scoped-gate leg, seq-551 dirScripts entry) and the
// headless-batch comp4 inclusion pin the post-freeze gate fix owed.
// Run: node --import tsx tests/sweep137/ui.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── Headless batch: comp4 runs by default ───────────────────────────
// Sweep 137 (Low): the fourth FlowJo compensation spec joined the
// default headless batch in the post-freeze gate fix (266275d9,
// after the sweep136 pin was written), but no pin named it — the
// sweep136 batch pin's required list ends at comp3 + plane23/24, so
// dropping comp4 from the batch passed every pin while
// `npm run test:e2e:headless` silently stopped running it. Parse the
// real batch array (not a substring probe) so a rename, a move out
// of the array, or a duplicate entry fails here.
await test("headless batch includes headless-flow-comp4", () => {
  const runner = read("scripts/run-headless-e2e.mjs");
  const batchDecl = /const batch = \[([^\]]*)\];/.exec(runner);
  assert.ok(batchDecl, "run-headless-e2e.mjs must declare the default batch array");
  const batch = [...batchDecl[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(batch.length > 0, "default batch must not be empty");
  assert.equal(new Set(batch).size, batch.length, "default batch has no duplicate specs");
  for (const spec of batch) {
    assert.ok(
      /^tests\/ui\/[^/]+\.spec\.ts$/.test(spec),
      `batch entry ${spec} is a tests/ui Playwright spec`,
    );
    assert.ok(existsSync(resolve(root, spec)), `batch entry ${spec} exists on disk`);
  }
  for (const spec of [
    "tests/ui/headless-flow-comp.spec.ts",
    "tests/ui/headless-flow-comp2.spec.ts",
    "tests/ui/headless-flow-comp3.spec.ts",
    "tests/ui/headless-flow-comp4.spec.ts",
    "tests/ui/plane23-search.spec.ts",
    "tests/ui/plane24-frame-provenance.spec.ts",
  ])
    assert.ok(batch.includes(spec), `default headless batch must run ${spec}`);
  // The batch is what the default (non---all) run executes, and the
  // npm script reaches this runner.
  assert.ok(
    runner.includes("const specs = all ? passthrough : [...batch, ...passthrough];"),
    "default run executes the batch, --all replaces it",
  );
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  assert.equal(pkg.scripts["test:e2e:headless"], "node scripts/run-headless-e2e.mjs");
});

// ── Wiring: test:sweep137 ───────────────────────────────────────────
// The other lanes' pin files (flow, updater-rust, lib-stats,
// test-infra) land in their own PRs; this pin asserts the wiring
// surfaces, and the full gate at drain runs the files once every
// cycle-137 PR has merged.
await test("test:sweep137 wiring: package, scoped gate, dirScripts", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const lanes = ["flow", "updater-rust", "ui", "lib-stats", "test-infra"];
  assert.equal(
    pkg.scripts["test:sweep137"],
    lanes.map((lane) => `node --import tsx tests/sweep137/${lane}.ts`).join(" && "),
    "test:sweep137 runs the sweep137 lane pins",
  );
  assert.ok(pkg.scripts.test.includes("npm run test:sweep137"), "npm test chains sweep137");
  assert.ok(
    read("scripts/scoped-gate.mjs").includes('["sweep137", [npm, "run", "test:sweep137"]]'),
    "scoped gate offers sweep137 leg",
  );
  assert.ok(
    read("tests/checks.ts").includes('sweep137: "test:sweep137"'),
    "seq-551 dirScripts knows sweep137",
  );
});

console.log(`\nsweep137 ui: ${passed} passed`);
