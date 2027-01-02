import assert from "node:assert/strict";
import { computeThreeCBacNorm, computeThreeCDigestQc, computeThreeCLoopFold } from "../src/lib/three-c-qpcr-loop-qc-calc";

// ddCt = (27 - 24) - (23 - 23) = 3 -> 100 * (1 - 2^-3) = 87.5%
const d = computeThreeCDigestQc({ ctCutSiteDigested: 27, ctCutSiteUndigested: 24, ctControlDigested: 23, ctControlUndigested: 23 });
assert.equal(d.ok, true);
if (d.ok) {
  assert.ok(Math.abs(d.digestionEfficiencyPct - 87.5) < 1e-12);
  assert.equal(d.tableData.columns.length, 3);
}

const b = computeThreeCBacNorm({ bacSlope: -3.321928, bacIntercept: 24, sampleCt: 27.321928, controlSlope: -3.321928, controlIntercept: 22, controlSampleCt: 25.321928 });
assert.equal(b.ok, true);
if (b.ok) {
  assert.ok(Math.abs(b.targetPcrEffPct - 100) < 0.1);
  assert.ok(Math.abs(b.normalizedCrosslinkFreq - 1) < 1e-6);
}

const l = computeThreeCLoopFold({ peakCrosslinkFreq: 0.85, flankingBaselineFreq: 0.22, unligatedControlFreq: 0.02 });
assert.equal(l.ok, true);
if (l.ok) assert.ok(l.verdict.startsWith("PASS"));

assert.equal(computeThreeCDigestQc({ ctCutSiteDigested: 2, ctCutSiteUndigested: 24, ctControlDigested: 23, ctControlUndigested: 23 }).ok, false);
console.log("ok   three-c-qpcr-loop-qc-calc tests passed");
