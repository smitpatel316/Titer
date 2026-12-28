import assert from "node:assert/strict";
import {
  computeDwellVolume,
  computeGradientScale,
  computeMobilePhasePrep,
} from "../src/lib/chromatography-gradient-calc";

// 1. Geometric gradient scaling
const sc = computeGradientScale({
  len1Mm: 150, id1Mm: 4.6, dp1Um: 5.0, flow1MlMin: 1.0, gradTime1Min: 20, injVol1Ul: 20,
  len2Mm: 50, id2Mm: 2.1, dp2Um: 1.7,
});
assert.equal(sc.ok, true);
assert.ok(sc.flow2MlMin > 0.5 && sc.flow2MlMin < 0.7);
assert.ok(sc.gradTime2Min > 1.5 && sc.gradTime2Min < 3.0);
assert.ok(sc.pressureRatio > 1.5);
assert.equal(computeGradientScale({
  len1Mm: 0, id1Mm: 4.6, dp1Um: 5, flow1MlMin: 1, gradTime1Min: 20, injVol1Ul: 20,
  len2Mm: 50, id2Mm: 2.1, dp2Um: 1.7,
}).ok, false);

// 2. Dwell volume & gradient slope
const dw = computeDwellVolume({
  dwellVolMl: 0.5, lenMm: 150, idMm: 4.6, flowMlMin: 1.0, startPctB: 5, endPctB: 95, gradTimeMin: 20,
});
assert.equal(dw.ok, true);
assert.ok(Math.abs(dw.dwellTimeMin - 0.5) < 1e-12);
assert.ok(dw.columnVoidVolMl > 1.5 && dw.columnVoidVolMl < 1.7);
assert.ok(dw.slopePctBPerCv > 5 && dw.slopePctBPerCv < 10);

// 3. Mobile phase prep & strict solvent validation
const mp = computeMobilePhasePrep({
  totalVolMl: 1000, organicPct: 50, organicType: "ACN", bufferMm: 10, saltMwGmol: 77.08,
});
assert.equal(mp.ok, true);
assert.equal(mp.organicVolMl, 500);
assert.equal(mp.aqueousVolMl, 500);
assert.ok(Math.abs(mp.saltMassMg - 770.8) < 1e-9);
assert.equal(computeMobilePhasePrep({
  totalVolMl: 1000, organicPct: 50, organicType: "DMSO" as "ACN", bufferMm: 10, saltMwGmol: 77.08,
}).ok, false);

console.log("chromatography-gradient-calc: 3/3 checks passed");
