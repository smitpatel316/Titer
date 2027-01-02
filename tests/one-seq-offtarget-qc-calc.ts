import assert from "node:assert/strict";
import { computeOneCleavageMix, computeOneLibraryQc, computeOneScoreQc } from "../src/lib/one-seq-offtarget-qc-calc";

const m = computeOneCleavageMix({ oligoPoolNgPerRxn: 30, rnpNmFinal: 200, rxnVolUl: 50, replicates: 3, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.equal(m.rnpFmolPerRxn, 10000);
  assert.ok(Math.abs(m.totalOligoNg - 99) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const s = computeOneScoreQc({ onTargetCleavedReads: 50000, topOffTargetCleavedReads: 2500, totalCleavedOffTargetsAbove001: 4, maxTopOneScore: 0.1 });
assert.equal(s.ok, true);
if (s.ok) {
  assert.ok(Math.abs(s.topOffTargetOneScore - 0.05) < 1e-12);
  assert.ok(s.verdict.startsWith("PASS"));
}

const l = computeOneLibraryQc({ designedTargets: 10000, detectedTargets: 9850, p90Coverage: 420, p10Coverage: 140, maxFoldSkew: 5 });
assert.equal(l.ok, true);
if (l.ok) {
  assert.ok(Math.abs(l.targetRecoveryPct - 98.5) < 1e-12);
  assert.ok(Math.abs(l.p90ToP10Skew - 3) < 1e-12);
}

assert.equal(computeOneLibraryQc({ designedTargets: 100, detectedTargets: 120, p90Coverage: 10, p10Coverage: 5, maxFoldSkew: 3 }).ok, false);
assert.equal(computeOneScoreQc({ onTargetCleavedReads: 0, topOffTargetCleavedReads: 10, totalCleavedOffTargetsAbove001: 1, maxTopOneScore: 0.1 }).ok, false);
console.log("ok   one-seq-offtarget-qc-calc tests passed");
