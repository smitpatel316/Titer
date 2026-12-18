/// <reference types="node" />
// Sweep 136 lane pins (UI): plane23-search + plane24-frame-provenance
// specs join the default headless E2E batch, test:sweep136 wiring.
// Run: node --import tsx tests/sweep136/ui.ts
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

// ── Headless batch: plane23/24 specs run by default ────────────────
// Sweep 136 (Low): both mocked-bridge specs existed under tests/ui
// but were absent from the batch in scripts/run-headless-e2e.mjs, so
// `npm run test:e2e:headless` never ran them — only --all / test:ui /
// the full Playwright suite did, unlike the headless-flow-comp*
// specs added to the batch in the same window. Parse the real batch
// array (not a substring probe) so a rename, a move out of the
// array, or a duplicate entry fails here.
await test("headless batch includes plane23-search + plane24-frame-provenance", () => {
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
    "tests/ui/headless-app.spec.ts",
    "tests/ui/headless-dialogs.spec.ts",
    "tests/ui/headless-telemetry.spec.ts",
    "tests/ui/headless-project.spec.ts",
    "tests/ui/headless-updater.spec.ts",
    "tests/ui/headless-flow.spec.ts",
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

await test("plane23/24 specs are mocked-bridge specs eligible for the batch", () => {
  // Both drive their fixture pages through the shared fixtures
  // (mocked Tauri bridge), like the headless-* specs — no Mac, no
  // native dialog — so the one-command headless gate can run them.
  for (const spec of ["plane23-search", "plane24-frame-provenance"]) {
    const source = read(`tests/ui/${spec}.spec.ts`);
    assert.ok(
      source.includes('from "./fixtures"'),
      `${spec}.spec.ts uses the mocked-bridge fixtures`,
    );
    assert.ok(
      source.includes(`page.goto("/tests/ui/${spec}.html")`),
      `${spec}.spec.ts drives its own fixture page`,
    );
    assert.ok(existsSync(resolve(root, `tests/ui/${spec}.html`)), `${spec}.html exists`);
  }
});

// ── Wiring: test:sweep136 ───────────────────────────────────────────
// The graphs-stats lane pin was dropped post-freeze at gate275, so
// four lane files is the whole set; this pin asserts the wiring
// surfaces, the gate at drain runs the files.
await test("test:sweep136 wiring: package, scoped gate, dirScripts", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const lanes = ["flow", "plugins", "updater-rust", "ui"];
  assert.equal(
    pkg.scripts["test:sweep136"],
    lanes.map((lane) => `node --import tsx tests/sweep136/${lane}.ts`).join(" && "),
    "test:sweep136 runs the merged sweep136 lane pins",
  );
  assert.ok(pkg.scripts.test.includes("npm run test:sweep136"), "npm test chains sweep136");
  assert.ok(
    read("scripts/scoped-gate.mjs").includes('["sweep136", [npm, "run", "test:sweep136"]]'),
    "scoped gate offers sweep136 leg",
  );
  assert.ok(
    read("tests/checks.ts").includes('sweep136: "test:sweep136"'),
    "seq-551 dirScripts knows sweep136",
  );
});

console.log(`\nsweep136 ui: ${passed} passed`);
