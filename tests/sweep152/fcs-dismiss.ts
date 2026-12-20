/// <reference types="node" />
// Sweep 152 pins (FCS dismiss): headless-fcs-lane-a dismissSheets
// broke after one 500ms quiet round, so the launch-queue-gated
// What's New sheet (arriving 900ms-15s after the feedback-consent
// dismissal) could block the FITC+/gate clicks; its busy-disabled
// "Don't share" re-click also burned a swallowed 30s click timeout.
// Run: node --import tsx tests/sweep152/fcs-dismiss.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

const spec = read("tests/ui/headless-fcs-lane-a.spec.ts");
const start = spec.indexOf("async function dismissSheets");
assert.ok(start >= 0, "dismissSheets not found in FCS lane A spec");
const dismissBody = spec.slice(start, spec.indexOf("\n}\n", start));

test("dismissSheets waits out a continuous ~2s quiet window, bounded ~30s", () => {
  assert.ok(dismissBody.includes("quietSince"));
  assert.ok(dismissBody.includes("Date.now() - quietSince >= 2000"));
  assert.ok(dismissBody.includes("const deadline = Date.now() + 30000"));
});

test("dismissSheets guards busy buttons and never burns a 30s click", () => {
  assert.ok(dismissBody.includes("isEnabled()"));
  assert.ok(dismissBody.includes("click({ timeout: 5000 })"));
  assert.ok(!dismissBody.includes("timeout: 30000"));
});

test("feedback-consent naming and explicit refill fill timeout", () => {
  assert.ok(!spec.includes("telemetry consent"));
  assert.ok(spec.includes("feedback consent"));
  assert.ok(spec.includes('.fill("FITC+", { timeout: 5000 })'));
});

test("dismissSheets re-runs before the Save-range-gate / sub-gate clicks", () => {
  const calls = spec.match(/await dismissSheets\(page\);/g) ?? [];
  assert.ok(calls.length >= 7, `expected >=7 dismissSheets calls, got ${calls.length}`);
});

test("sweep152 suite is wired into test chain and scoped gate", () => {
  assert.ok(read("package.json").includes('"test:sweep152"'));
  assert.ok(read("scripts/scoped-gate.mjs").includes('"sweep152"'));
});

console.log(`sweep152 fcs-dismiss: ${passed} passed`);
