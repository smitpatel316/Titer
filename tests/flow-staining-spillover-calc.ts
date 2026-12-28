import assert from "node:assert/strict";
import { computeSpillover, computeStainingIndex } from "../src/lib/flow-staining-spillover-calc";
let passed = 0;
const si = computeStainingIndex({ posMedian: 5000, negMedian: 200, negRsd: 80 });
assert.equal(si.ok, true);
if (si.ok) assert.ok(Math.abs(si.stainingIndex - 30) < 1e-12);
passed++;
const spill = computeSpillover({
  primaryMedian: 10000, secondaryMedian: 650, unstainedMedian: 150,
  primaryRsd: 1200, secondaryNegRsd: 80,
});
assert.equal(spill.ok, true);
if (spill.ok) {
  assert.ok(Math.abs(spill.spilloverPct - (500 / 9850) * 100) < 1e-9);
  assert.ok(spill.spreadingSd > 80 && spill.resolutionLossPct > 0);
}
passed++;
assert.equal(computeStainingIndex({ posMedian: 100, negMedian: 200, negRsd: 80 }).ok, false);
assert.equal(computeStainingIndex({ posMedian: 500, negMedian: 200, negRsd: 0 }).ok, false);
assert.equal(computeSpillover({ primaryMedian: 100, secondaryMedian: 650, unstainedMedian: 150, primaryRsd: 10, secondaryNegRsd: 80 }).ok, false);
passed++;

// CodeRabbit #817: each detector subtracts its own unstained median:
// (1050-1000)/(1100-100) = 5%, not 50%.
const perDetector = computeSpillover({ primaryMedian: 1100, secondaryMedian: 1050, unstainedPrimaryMedian: 100, unstainedSecondaryMedian: 1000, primaryRsd: 100, secondaryNegRsd: 50 });
assert.equal(perDetector.ok, true);
if (perDetector.ok) assert.ok(Math.abs(perDetector.spilloverPct - 5) < 1e-9);
passed++;
console.log(`flow-staining-spillover-calc: ${passed}/4 checks passed`);
