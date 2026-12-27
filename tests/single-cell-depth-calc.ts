import assert from "node:assert/strict";
import {
  computeCaptureDoublets,
  computeRareCellPower,
  computeSequencingBudget,
  poissonUpperTail,
} from "../src/lib/single-cell-depth-calc";

// Check 1: 10,000 cells => 8.0% doublet rate & exact loading
const cap = computeCaptureDoublets({
  targetRecoveredCells: 10_000,
  captureEfficiencyPct: 65,
  doubletRatePer1kPct: 0.8,
});
assert.equal(cap.ok, true);
assert.ok(Math.abs(cap.expectedDoubletPct - 8) < 1e-9);
assert.equal(cap.cellsToLoad, Math.ceil(10_000 / 0.65));

// Check 2: Sequencing budget exact
const seq = computeSequencingBudget({
  recoveredCells: 10_000,
  readsPerCell: 50_000,
  readLengthBp: 150,
  laneCapacityMillions: 400,
});
assert.equal(seq.ok, true);
assert.ok(Math.abs(seq.totalReadsMillions - 500) < 1e-9);
assert.ok(Math.abs(seq.lanesRequired - 1.25) < 1e-9);

// Check 3: Rare-cell power exact Poisson upper tail & guards
const pow = computeRareCellPower({ rareFreqPct: 1, minCellsWanted: 10, confidencePct: 95 });
assert.equal(pow.ok, true);
assert.ok(pow.achievedConfidencePct >= 95);
assert.ok(poissonUpperTail((pow.cellsRequired - 1) * 0.01, 10) < 0.9501);

assert.equal(
  computeCaptureDoublets({ targetRecoveredCells: 0, captureEfficiencyPct: 65 }).ok,
  false,
);
assert.equal(computeRareCellPower({ rareFreqPct: 0, minCellsWanted: 10 }).ok, false);

console.log("single-cell-depth-calc: 3/3 checks passed");
