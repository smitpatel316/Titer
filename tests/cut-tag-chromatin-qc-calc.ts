import assert from "node:assert/strict";
import { computeCutTagFripQc, computeCutTagMix, computeCutTagSpikeQc } from "../src/lib/cut-tag-chromatin-qc-calc";

const m = computeCutTagMix({ sampleCount: 12, cellsPerRxn: 100000, conABeadsUlPerRxn: 10, paTn5MixUlPerRxn: 100, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalConABeadsUl - 132) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const f = computeCutTagFripQc({ readsInPeaks: 1800000, mappedReads: 5000000, targetPeakSignal: 85, iggControlSignal: 6, minFripPct: 20 });
assert.equal(f.ok, true);
if (f.ok) {
  assert.ok(Math.abs(f.fripPct - 36) < 1e-12);
  assert.ok(f.verdict.startsWith("PASS"));
}

const s = computeCutTagSpikeQc({ targetAlignedReads: 5000000, ecoliSpikeInReads: 12500, scaleConstant: 10000, duplicateReadsPct: 18 });
assert.equal(s.ok, true);
if (s.ok) assert.ok(Math.abs(s.spikeInScaleFactor - 0.8) < 1e-12);

assert.equal(computeCutTagFripQc({ readsInPeaks: 600, mappedReads: 500, targetPeakSignal: 10, iggControlSignal: 1, minFripPct: 10 }).ok, false);
assert.equal(computeCutTagSpikeQc({ targetAlignedReads: 1000, ecoliSpikeInReads: 0, scaleConstant: 10000, duplicateReadsPct: 10 }).ok, false);
console.log("ok   cut-tag-chromatin-qc-calc tests passed");
