import assert from "node:assert/strict";
import {
  computeGrowthTgi,
  computeMatrigelDomes,
  computeSpheroidVolume,
} from "../src/lib/organoid-spheroid-calc";

// Check 1: Sphere L=W=200 um exact volume (pi/6)*8 nL
const vol = computeSpheroidVolume({ lengthUm: 200, widthUm: 200 });
assert.equal(vol.ok, true);
assert.ok(Math.abs(vol.volumeNl - (Math.PI / 6) * 8) < 1e-9);
assert.ok(Math.abs(vol.equivDiamUm - 200) < 1e-9);

// Check 2: TGI 50% and exact doubling time
const tgi = computeGrowthTgi({
  treatedV0: 100,
  treatedVf: 200,
  controlV0: 100,
  controlVf: 300,
  days: 7,
});
assert.equal(tgi.ok, true);
assert.ok(Math.abs(tgi.tgiPct - 50) < 1e-9);
assert.ok(Math.abs(tgi.controlDoublingDays - (7 * Math.LN2) / Math.log(3)) < 1e-9);

// Check 3: Matrigel dome prep with 10% overage + guards
const mat = computeMatrigelDomes({
  domes: 12,
  domeVolUl: 50,
  organoidsPerDome: 100,
  overagePct: 10,
});
assert.equal(mat.ok, true);
assert.ok(Math.abs(mat.totalMatrigelUl - 660) < 1e-9);
assert.equal(mat.totalOrganoids, 1320);

assert.equal(computeSpheroidVolume({ lengthUm: 0, widthUm: 200 }).ok, false);
assert.equal(
  computeGrowthTgi({ treatedV0: 100, treatedVf: 120, controlV0: 200, controlVf: 150, days: 7 }).ok,
  false,
);

console.log("organoid-spheroid-calc: 3/3 checks passed");
