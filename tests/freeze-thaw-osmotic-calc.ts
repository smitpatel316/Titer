import assert from "node:assert/strict";
import {
  computeCpaOsmolality,
  computeStepwiseDilution,
  computeThawRecovery,
} from "../src/lib/freeze-thaw-osmotic-calc";

let passed = 0;

// 1. Exact 10% DMSO molarity (~1.408 M) & osmolality
const dmso = computeCpaOsmolality({ agent: "dmso", concPct: 10, baseOsmMosmKg: 300 });
assert.equal(dmso.ok, true);
if (dmso.ok) {
  assert.ok(Math.abs(dmso.molarityM - 110 / 78.13) < 1e-9);
  assert.ok(Math.abs(dmso.totalOsmMosmKg - (300 + (110 / 78.13) * 1000)) < 1e-6);
}
passed++;

// 2. Stepwise wash count (1.4 -> 0.1 at 2x/step -> 4 steps)
const dil = computeStepwiseDilution({ c0M: 1.4, cFinalM: 0.1, stepFactor: 2 });
assert.equal(dil.ok, true);
if (dil.ok) {
  assert.equal(dil.nSteps, 4);
  assert.equal(dil.totalFold, 16);
  assert.ok(Math.abs(dil.achievedFinalM - 1.4 / 16) < 1e-9);
}
passed++;

// 3. Viability / recovery + strict rejections
const rec = computeThawRecovery({ liveCount: 180, deadCount: 20, preViable: 10, postViable: 8 });
assert.equal(rec.ok, true);
if (rec.ok) {
  assert.ok(Math.abs(rec.viabilityPct - 90) < 1e-9);
  assert.ok(Math.abs(rec.recoveryPct - 80) < 1e-9);
  assert.ok(Math.abs(rec.effectiveYieldPct - 72) < 1e-9);
}
assert.equal(computeCpaOsmolality({ agent: "dmso", concPct: 0 }).ok, false);
assert.equal(computeCpaOsmolality({ agent: "unknown" as never, concPct: 10 }).ok, false);
assert.equal(computeStepwiseDilution({ c0M: 1, cFinalM: 2, stepFactor: 2 }).ok, false);
assert.equal(computeThawRecovery({ liveCount: 0, deadCount: 0, preViable: 10, postViable: 8 }).ok, false);
passed++;

console.log(`freeze-thaw-osmotic-calc: ${passed}/3 checks passed`);
