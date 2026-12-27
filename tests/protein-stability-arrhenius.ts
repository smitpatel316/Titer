import assert from "node:assert/strict";
import {
  computeArrheniusStability,
  computeGibbsHelmholtz,
  computeQ10ShelfLife,
} from "../src/lib/protein-stability-arrhenius";

let passed = 0;

// 1. Arrhenius acceleration & first-order t1/2, t90
const arr = computeArrheniusStability({
  eaKjMol: 80,
  tRefC: 5,
  tAccC: 25,
  accTimeDays: 90,
  kRefPerDay: 0.0002,
});
assert.equal(arr.ok, true);
if (arr.ok) {
  const expectedAf = Math.exp((80 / 8.314462618e-3) * (1 / 278.15 - 1 / 298.15));
  assert.ok(Math.abs(arr.accelerationFactor - expectedAf) < 1e-6);
  assert.ok(Math.abs(arr.predictedShelfLifeDays - 90 * expectedAf) < 1e-4);
  assert.ok(arr.tHalfRefDays !== null && Math.abs(arr.tHalfRefDays - Math.LN2 / 0.0002) < 1e-6);
  assert.ok(arr.t90RefDays !== null && Math.abs(arr.t90RefDays - -Math.log(0.9) / 0.0002) < 1e-6);
}
passed++;

// 2. Gibbs-Helmholtz exact 0 / 0.5 at Tm and monotonicity around Tm
const atTm = computeGibbsHelmholtz({ tempC: 65, tmC: 65, deltaHmKjMol: 400, deltaCpKjMolK: 10 });
const belowTm = computeGibbsHelmholtz({ tempC: 25, tmC: 65, deltaHmKjMol: 400, deltaCpKjMolK: 10 });
const aboveTm = computeGibbsHelmholtz({ tempC: 80, tmC: 65, deltaHmKjMol: 400, deltaCpKjMolK: 10 });
assert.equal(atTm.ok, true);
assert.equal(belowTm.ok, true);
assert.equal(aboveTm.ok, true);
if (atTm.ok && belowTm.ok && aboveTm.ok) {
  assert.equal(atTm.deltaGKjMol, 0);
  assert.equal(atTm.foldedFraction, 0.5);
  assert.ok(belowTm.deltaGKjMol > 0 && belowTm.foldedFraction > 0.99);
  assert.ok(aboveTm.deltaGKjMol < 0 && aboveTm.foldedFraction < 0.01);
}
passed++;

// 3. Q10 rule-of-thumb + strict invalid input rejections
const q = computeQ10ShelfLife({ q10: 2, tRefC: 5, tAccC: 25, accTimeDays: 90 });
assert.equal(q.ok, true);
if (q.ok) {
  assert.ok(Math.abs(q.accelerationFactor - 4) < 1e-9);
  assert.ok(Math.abs(q.predictedShelfLifeDays - 360) < 1e-9);
}
assert.equal(computeArrheniusStability({ eaKjMol: 0, tRefC: 5, tAccC: 25, accTimeDays: 90 }).ok, false);
assert.equal(computeGibbsHelmholtz({ tempC: -300, tmC: 65, deltaHmKjMol: 400, deltaCpKjMolK: 10 }).ok, false);
assert.equal(computeQ10ShelfLife({ q10: -2, tRefC: 5, tAccC: 25, accTimeDays: 90 }).ok, false);
passed++;

console.log(`protein-stability-arrhenius: ${passed}/3 checks passed`);
