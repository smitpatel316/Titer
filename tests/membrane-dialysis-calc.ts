import assert from "node:assert/strict";
import {
  computeBatchDialysis,
  computeDiafiltration,
  computeMwcoRecommendation,
} from "../src/lib/membrane-dialysis-calc";

// 1. Batch dialysis exact geometric decay
const batch = computeBatchDialysis({
  sampleVolMl: 10,
  bathVolMl: 90,
  initialConcMm: 500,
  exchanges: 3,
  targetConcMm: 1,
});
assert.equal(batch.ok, true);
assert.ok(Math.abs(batch.finalConcMm - 0.5) < 1e-12);
assert.ok(Math.abs(batch.foldReduction - 1000) < 1e-9);
assert.equal(batch.minExchangesForTarget, 3);
assert.equal(computeBatchDialysis({ sampleVolMl: 10, bathVolMl: 90, initialConcMm: 500, exchanges: 2.5 }).ok, false);

// 2. Continuous diafiltration exponential washout
const df = computeDiafiltration({
  sampleVolMl: 10,
  diavolumes: 5,
  initialConcMm: 100,
  sievingCoeff: 1,
  targetRemovalPct: 99,
});
assert.equal(df.ok, true);
assert.ok(Math.abs(df.residualConcMm - 100 * Math.exp(-5)) < 1e-12);
assert.ok(Math.abs(df.bufferVolMl - 50) < 1e-12);
assert.ok(df.diavolumesForTarget !== null && Math.abs(df.diavolumesForTarget - Math.log(100)) < 1e-9);
assert.equal(computeDiafiltration({ sampleVolMl: 10, diavolumes: 5, initialConcMm: 100, sievingCoeff: 1.5 }).ok, false);

// 3. MWCO window
const mw = computeMwcoRecommendation({ targetMwKda: 150, contaminantMwKda: 5 });
assert.equal(mw.ok, true);
assert.equal(mw.minMwcoKda, 15);
assert.equal(mw.maxMwcoKda, 50);
assert.equal(mw.feasible, true);
const narrow = computeMwcoRecommendation({ targetMwKda: 50, contaminantMwKda: 20 });
assert.equal(narrow.ok, true);
assert.equal(narrow.feasible, false);
assert.equal(computeMwcoRecommendation({ targetMwKda: 10, contaminantMwKda: 20 }).ok, false);

console.log("membrane-dialysis-calc: 3/3 checks passed");
