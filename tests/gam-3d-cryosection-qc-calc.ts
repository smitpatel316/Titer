import assert from "node:assert/strict";
import { computeGamLdQc, computeGamNpPlan, computeGamWindowQc } from "../src/lib/gam-3d-cryosection-qc-calc";

const p = computeGamNpPlan({ npCount: 480, sliceThicknessNm: 220, nuclearDiameterUm: 9, readsPerNpThousands: 500 });
assert.equal(p.ok, true);
if (p.ok) {
  assert.ok(Math.abs(p.totalReadsMillions - 240) < 1e-12);
  assert.equal(p.tableData.columns.length, 3);
}

const w = computeGamWindowQc({ totalNps: 480, passingNps: 410, meanWindowDetectionPct: 9.5, orphanWindowPct: 24 });
assert.equal(w.ok, true);
if (w.ok) assert.ok(w.verdict.startsWith("PASS"));

const l = computeGamLdQc({ coSegFreq: 0.045, locusAFreq: 0.09, locusBFreq: 0.08 });
assert.equal(l.ok, true);
if (l.ok) assert.ok(l.dPrime > 0.5);

assert.equal(computeGamLdQc({ coSegFreq: 0.2, locusAFreq: 0.1, locusBFreq: 0.1 }).ok, false);
console.log("ok   gam-3d-cryosection-qc-calc tests passed");
