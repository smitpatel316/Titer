import assert from "node:assert/strict";
import {
  computeDlsPdi,
  computeStokesEinstein,
  computeZetaPotential,
} from "../src/lib/dls-zeta-calc";

// Check 1: Stokes-Einstein exact at 25C water
const se = computeStokesEinstein({ diffusionUm2Sec: 4.9, tempC: 25, viscosityCp: 0.89 });
assert.equal(se.ok, true);
assert.ok(se.dhNm > 95 && se.dhNm < 105, `dh=${se.dhNm}`);
assert.ok(Math.abs(se.rhNm - se.dhNm / 2) < 1e-12);

// Check 2: PDI exact & grade
const pdi = computeDlsPdi({ zAvgNm: 100, peakSdNm: 25 });
assert.equal(pdi.ok, true);
assert.ok(Math.abs(pdi.pdi - 0.0625) < 1e-9);
assert.equal(pdi.grade, "Monodisperse");

// Check 3: Smoluchowski vs Huckel exact factor of 1.5 + guards
const sm = computeZetaPotential({ mobilityUmCmVs: -2.35, model: "smoluchowski" });
const hk = computeZetaPotential({ mobilityUmCmVs: -2.35, model: "huckel" });
assert.equal(sm.ok, true);
assert.equal(hk.ok, true);
assert.ok(Math.abs(sm.zetaMv - -30.14) < 0.1, `zeta=${sm.zetaMv}`);
assert.ok(Math.abs(hk.zetaMv / sm.zetaMv - 1.5) < 1e-9);

assert.equal(computeStokesEinstein({ diffusionUm2Sec: 0 }).ok, false);
assert.equal(computeDlsPdi({ zAvgNm: 0, peakSdNm: 10 }).ok, false);

console.log("dls-zeta-calc: 3/3 checks passed");
