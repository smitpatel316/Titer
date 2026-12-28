import assert from "node:assert/strict";
import { computeHendersonHasselbalch, computeIonicStrength, computeTrisTemperature, parseIonText } from "../src/lib/buffer-ionic-strength-calc";
let passed = 0;
const nacl = computeIonicStrength([{ name: "Na+", concMm: 150, charge: 1 }, { name: "Cl-", concMm: 150, charge: -1 }], 25);
assert.equal(nacl.ok, true);
if (nacl.ok) {
  assert.ok(Math.abs(nacl.ionicStrengthMm - 150) < 1e-12);
  assert.ok(nacl.debyeLengthNm > 0.77 && nacl.debyeLengthNm < 0.80); // 0.304/sqrt(0.15)
}
const withMg = computeIonicStrength([
  { name: "Na+", concMm: 150, charge: 1 }, { name: "Cl-", concMm: 150, charge: -1 },
  { name: "Mg2+", concMm: 2, charge: 2 }, { name: "SO4--", concMm: 2, charge: -2 },
], 25);
assert.equal(withMg.ok, true);
if (withMg.ok) assert.ok(Math.abs(withMg.ionicStrengthMm - 158) < 1e-12);
passed++;
const hh = computeHendersonHasselbalch({ pKa: 7.2, pH: 7.2, totalMm: 50 });
assert.equal(hh.ok, true);
if (hh.ok) {
  assert.ok(Math.abs(hh.ratioBaseToAcid - 1) < 1e-12);
  assert.ok(Math.abs(hh.acidMm - 25) < 1e-9 && Math.abs(hh.baseMm - 25) < 1e-9);
  assert.ok(hh.bufferCapacityMmPerPh > 28 && hh.bufferCapacityMmPerPh < 29.5);
}
passed++;
const tris = computeTrisTemperature({ pHSet: 8.0, tempSetC: 25, tempUseC: 4 });
assert.equal(tris.ok, true);
if (tris.ok) {
  assert.ok(Math.abs(tris.pHAtTemp - 8.588) < 1e-9);
  assert.ok(Math.abs(tris.pKaAtTemp - 8.658) < 1e-9);
}
passed++;
assert.equal(computeIonicStrength([{ name: "X", concMm: 10, charge: 0 }]).ok, false);
assert.equal(computeIonicStrength([{ name: "X", concMm: -1, charge: 1 }]).ok, false);
assert.equal(computeHendersonHasselbalch({ pKa: 7.2, pH: 7.4, totalMm: 0 }).ok, false);
assert.equal(parseIonText("name, mM, z\nNa+, 150, 1").ok, true);
assert.equal(parseIonText("Na+ 150").ok, false);
passed++;
console.log(`buffer-ionic-strength-calc: ${passed}/4 checks passed`);
