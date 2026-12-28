import assert from "node:assert/strict";
import {
  computeHendersonHasselbalch,
  computeIonicStrength,
  computePkaTempShift,
} from "../src/lib/buffer-ionic-strength-calc";

let passed = 0;

// 1. Exact ionic strength (1:1 and 1:2 salts) + Debye length
const i1 = computeIonicStrength({ naclMm: 150, kclMm: 0, mgcl2Mm: 0, cacl2Mm: 0 });
const i2 = computeIonicStrength({ naclMm: 0, kclMm: 0, mgcl2Mm: 10, cacl2Mm: 0 });
assert.equal(i1.ok && i2.ok, true);
if (i1.ok && i2.ok) {
  assert.ok(Math.abs(i1.ionicStrengthM - 0.15) < 1e-12);
  assert.ok(Math.abs(i2.ionicStrengthM - 0.03) < 1e-12);
  assert.ok(Math.abs(i1.debyeNm - 0.304 / Math.sqrt(0.15)) < 1e-9);
}
passed++;

// 2. Exact Henderson-Hasselbalch (pH = pKa -> 50/50 split)
const hh = computeHendersonHasselbalch({ pH: 7.4, pKa: 7.4, totalMm: 100, volMl: 500 });
assert.equal(hh.ok, true);
if (hh.ok) {
  assert.ok(Math.abs(hh.ratioBaseToAcid - 1) < 1e-12);
  assert.ok(Math.abs(hh.baseMm - 50) < 1e-12);
  assert.ok(Math.abs(hh.acidMm - 50) < 1e-12);
  assert.ok(Math.abs(hh.baseMmol - 25) < 1e-12);
}
passed++;

// 3. Exact Tris pKa(T) shift + strict rejections
const pt = computePkaTempShift({ pka25: 8.06, dpkaPerC: -0.028, tempC: 4 });
assert.equal(pt.ok, true);
if (pt.ok) {
  assert.ok(Math.abs(pt.deltaPka - -0.028 * -21) < 1e-12);
  assert.ok(Math.abs(pt.pkaAtT - 8.648) < 1e-12);
}
assert.equal(computeIonicStrength({ naclMm: 0, kclMm: 0, mgcl2Mm: 0, cacl2Mm: 0 }).ok, false);
assert.equal(computeHendersonHasselbalch({ pH: 7, pKa: 7, totalMm: 0, volMl: 500 }).ok, false);
assert.equal(computePkaTempShift({ pka25: 8.06, dpkaPerC: -0.028, tempC: -300 }).ok, false);
passed++;

console.log(`buffer-ionic-strength-calc: ${passed}/3 checks passed`);
