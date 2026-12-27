import assert from "node:assert/strict";
import {
  computeDwellDelay,
  computeGeometricScale,
  computeUspSuitability,
} from "../src/lib/hplc-method-transfer";

let passed = 0;

// 1. Exact geometric scaling + USP <621> allowable band
const scale = computeGeometricScale({
  l1Mm: 150,
  d1Mm: 4.6,
  dp1Um: 5,
  flow1MlMin: 1.0,
  inj1Ul: 20,
  gradTime1Min: 20,
  l2Mm: 50,
  d2Mm: 2.1,
  dp2Um: 1.7,
});
assert.equal(scale.ok, true);
if (scale.ok) {
  assert.ok(Math.abs(scale.scaledFlowMlMin - 0.6130) < 0.002);
  assert.ok(Math.abs(scale.scaledInjUl - 1.389) < 0.01);
  assert.ok(Math.abs(scale.scaledGradTimeMin - 2.267) < 0.01);
  assert.equal(scale.usp621Compliant, true);
}
passed++;

// 2. USP suitability: k', alpha, N, Rs
const usp = computeUspSuitability({
  t0Min: 1.0,
  tR1Min: 4.2,
  tR2Min: 5.0,
  w1Min: 0.22,
  w2Min: 0.24,
  w50Min: 0.14,
});
assert.equal(usp.ok, true);
if (usp.ok) {
  assert.ok(Math.abs(usp.k1 - 3.2) < 1e-9);
  assert.ok(Math.abs(usp.k2 - 4.0) < 1e-9);
  assert.ok(Math.abs(usp.selectivityAlpha - 1.25) < 1e-9);
  assert.ok(Math.abs(usp.resolution - 1.6 / 0.46) < 1e-9);
  assert.ok(Math.abs(usp.platesTangent - 16 * (5.0 / 0.24) ** 2) < 1e-6);
}
passed++;

// 3. Dwell delay + strict invalid input rejections
const dwell = computeDwellDelay({
  lengthMm: 150,
  diameterMm: 4.6,
  porosity: 0.68,
  flowMlMin: 1.0,
  dwellVolMl: 1.2,
});
assert.equal(dwell.ok, true);
if (dwell.ok) {
  const expectedVm = Math.PI * (0.23 ** 2) * 15 * 0.68;
  assert.ok(Math.abs(dwell.voidVolMl - expectedVm) < 1e-9);
  assert.ok(Math.abs(dwell.dwellTimeMin - 1.2) < 1e-9);
}
assert.equal(computeGeometricScale({ l1Mm: 0, d1Mm: 4.6, dp1Um: 5, flow1MlMin: 1, inj1Ul: 10, gradTime1Min: 10, l2Mm: 50, d2Mm: 2.1, dp2Um: 1.7 }).ok, false);
assert.equal(computeUspSuitability({ t0Min: 2, tR1Min: 2, tR2Min: 3, w1Min: 0.2, w2Min: 0.2, w50Min: 0.1 }).ok, false);
assert.equal(computeDwellDelay({ lengthMm: 150, diameterMm: 4.6, porosity: 1.2, flowMlMin: 1, dwellVolMl: 1 }).ok, false);
passed++;

console.log(`hplc-method-transfer: ${passed}/3 checks passed`);
