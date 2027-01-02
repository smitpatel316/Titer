import assert from "node:assert/strict";
import { computeCaptureCDupQc, computeCaptureCOligoMix, computeCaptureCOnTarget } from "../src/lib/capture-c-target-qc-calc";

const m = computeCaptureCOligoMix({ viewpointCount: 40, probesPerViewpoint: 2, libraryCount: 6, libUgPerHyb: 2, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.equal(m.totalProbes, 80);
  assert.ok(Math.abs(m.probePoolFmolPerHyb - 232) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const ot = computeCaptureCOnTarget({ mappedPairsTotal: 20000000, onTargetCapturePairs: 9000000, cisReporterPairs: 1200000, transReporterPairs: 200000, viewpointCount: 40 });
assert.equal(ot.ok, true);
if (ot.ok) {
  assert.ok(Math.abs(ot.onTargetPct - 45) < 1e-12);
  assert.ok(ot.verdict.startsWith("PASS"));
}

const d = computeCaptureCDupQc({ pcrDupPct: 38, uninformativePct: 15, foldEnrichment: 8500, minFoldEnrichment: 1000 });
assert.equal(d.ok, true);
if (d.ok) assert.ok(d.verdict.startsWith("PASS"));

assert.equal(computeCaptureCOnTarget({ mappedPairsTotal: 100, onTargetCapturePairs: 200, cisReporterPairs: 10, transReporterPairs: 5, viewpointCount: 1 }).ok, false);
console.log("ok   capture-c-target-qc-calc tests passed");
