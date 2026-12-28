import assert from "node:assert/strict";
import {
  computeAnisotropyPolarization,
  computePerrinHydrodynamics,
  fitAnisotropyKd,
  parseAnisotropyCurveText,
} from "../src/lib/fluorescence-anisotropy-calc";

// 1. Anisotropy / mP / bound fraction exact
const a = computeAnisotropyPolarization({ iParallel: 1500, iPerp: 1000, gFactor: 1, rFree: 0.04, rBound: 0.2 });
assert.equal(a.ok, true);
assert.ok(Math.abs(a.anisotropy - 500 / 3500) < 1e-12);
assert.ok(Math.abs(a.polarizationMp - 200) < 1e-12);
assert.ok(a.boundFraction !== null && a.boundFraction > 0.6 && a.boundFraction < 0.7);

// 2. Quadratic tight-binding Kd exact recovery
const lt = 5;
const kdTrue = 25;
const rf = 0.04;
const rb = 0.2;
const curve = [0, 2, 5, 10, 20, 50, 100, 200, 500].map((rt) => {
  const b = lt + rt + kdTrue;
  const fb = (b - Math.sqrt(b * b - 4 * lt * rt)) / (2 * lt);
  return { proteinNm: rt, r: rf + (rb - rf) * fb };
});
const fit = fitAnisotropyKd({ points: curve, tracerConcNm: lt, rFree: rf, rBound: rb });
assert.equal(fit.ok, true);
assert.ok(Math.abs(fit.kdNm - kdTrue) < 1e-3);
assert.ok(fit.r2 > 0.9999);

// 3. Perrin hydrodynamics & guards
const p = computePerrinHydrodynamics({ lifetimeNs: 4, r0: 0.35, rMeasured: 0.175 });
assert.equal(p.ok, true);
assert.ok(Math.abs(p.thetaNs - 4) < 1e-12);
assert.ok(p.rhNm > 1 && p.rhNm < 3);
assert.equal(computePerrinHydrodynamics({ lifetimeNs: 4, r0: 0.35, rMeasured: 0.36 }).ok, false);
assert.equal(parseAnisotropyCurveText("NaN, 0.1\n1,0.1\n2,0.1\n3,0.1\n4,0.1").ok, false);

console.log("fluorescence-anisotropy-calc: 3/3 checks passed");
