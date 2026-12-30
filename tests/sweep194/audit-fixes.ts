// Sweep cycle 194 pins: audit of Batches 124-143 (hub 464 -> 528).
// Fuzzing every Batch 128-143 MCP example with each numeric leaf
// mutated to 0/-1/1e308/1e-308/1e200/-1e308 (2952 runs) found 360
// fabricated successes: 32 of 64 new engines returned ok:true with
// NaN/Infinity fields rendered into their tables. Every ok:true
// return in those engines now goes through finiteOk
// (src/lib/finite-result.ts); the same fuzz is 0 flags. These pins
// cover representative previously-flagged tools plus the guard.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { finiteOk } from "../../src/lib/finite-result";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("finiteOk rejects non-finite fields and NaN/Infinity table text", () => {
  assert.equal(finiteOk({ ok: true as const, x: 1.5 }).ok, true);
  assert.equal(finiteOk({ ok: true as const, x: Number.NaN }).ok, false);
  assert.equal(finiteOk({ ok: true as const, x: Infinity }).ok, false);
  assert.equal(
    finiteOk({ ok: true as const, rows: [["CI", "[NaN, NaN]"]] }).ok, false);
  assert.equal(
    finiteOk({ ok: true as const, rows: [["note", "finite"]] }).ok, true);
});

check("previously-flagged tools fail loudly at extreme magnitudes", () => {
  const cases: [string, Record<string, unknown>][] = [
    ["clsi-ep09-bias-limits", { ref: [1e308, 80, 100, 125, 160, 200],
      test: [51, 82, 103, 127, 165, 204], mdl: 125, cvPct: 3, teaPct: 15 }],
    ["hotelling-t2-paired-profile", { matrix: [[1e308, 14, 19], [12, 15, 21],
      [9, 13, 18], [11, 16, 22], [13, 17, 24], [10, 15, 20], [14, 18, 25]] }],
    ["sirna-knockdown-transfect",
      { ...WORKBENCH_MCP_EXAMPLES["sirna-knockdown-transfect"], finalNm: 1e308 }],
    ["ligand-efficiency-metrics",
      { ...WORKBENCH_MCP_EXAMPLES["ligand-efficiency-metrics"], pIc50: 1e308 }],
    ["clsi-ep25-reagent-stability",
      { ...WORKBENCH_MCP_EXAMPLES["clsi-ep25-reagent-stability"], driftLimit: 1e308 }],
  ];
  for (const [id, input] of cases) {
    const r = runWorkbenchCalculator(id, input) as { ok?: boolean };
    assert.equal(r.ok, false, `${id} must not fabricate success`);
  }
});

check("hub holds at least the 572 release tools and sweep194 is chained", () => {
  // Sweep 195: floor, not exact — Batches 155-158 (588) landed on
  // main after the 2.43.0 staging cut and this exact pin went stale
  // at the union merge; exact counts are sweep180-193's job.
  assert.ok(WORKBENCH_TOOLS.length >= 572);
  const pkg = JSON.parse(readFileSync(
    new URL("../../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.scripts["test:sweep194"].includes("tests/sweep194/"));
  assert.ok(pkg.scripts.test.includes("npm run test:sweep194"));
  const gate = readFileSync(
    new URL("../../scripts/scoped-gate.mjs", import.meta.url), "utf8");
  assert.ok(gate.includes('"sweep194"'));
});

console.log(`${passed}/3 sweep194 checks passed.`);
