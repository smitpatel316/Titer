import assert from "node:assert/strict";
import { computeCutRunDigestMix, computeCutRunFragQc, computeCutRunSpikeQc } from "../src/lib/cut-run-chromatin-qc-calc";

const m = computeCutRunDigestMix({ sampleCount: 10, cellsPerRxn: 250000, pagMnaseUlPerRxn: 2.5, cacl2VolUlPerRxn: 2, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalPagMnaseUl - 27.5) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const f = computeCutRunFragQc({ shortTfFragments: 1200000, mononucleosomeFragments: 2400000, longFragments: 400000, readsInPeaks: 1400000, totalMappedReads: 4000000 });
assert.equal(f.ok, true);
if (f.ok) {
  assert.ok(Math.abs(f.shortTfSharePct - 30) < 1e-12);
  assert.ok(Math.abs(f.fripPct - 35) < 1e-12);
}

const s = computeCutRunSpikeQc({ targetMappedReads: 4000000, spikeInMappedReads: 20000, iggMappedReads: 400000, scaleConstant: 10000 });
assert.equal(s.ok, true);
if (s.ok) {
  assert.ok(Math.abs(s.calibrationScaleFactor - 0.5) < 1e-12);
  assert.equal(s.targetToIggRatio, 10);
}

assert.equal(computeCutRunSpikeQc({ targetMappedReads: 100, spikeInMappedReads: 0, iggMappedReads: 10, scaleConstant: 10000 }).ok, false);
console.log("ok   cut-run-chromatin-qc-calc tests passed");
