import assert from "node:assert/strict";
import {
  computeChengPrusoff,
  computeScatchardLinear,
  computeSpecificActivityFmol,
} from "../src/lib/radioligand-binding-calc";

// Check 1: Cheng-Prusoff exact
const ki = computeChengPrusoff({ ic50Nm: 30, radioligandNm: 2, kdNm: 1 });
assert.equal(ki.ok, true);
assert.ok(Math.abs(ki.kiNm - 10) < 1e-9);
assert.ok(Math.abs(ki.pKi - 8) < 1e-9);

// Check 2: DPM -> fmol exact (2220 dpm at 50 Ci/mmol = 20 fmol; in 100 uL = 0.2 nM)
const sa = computeSpecificActivityFmol({
  cpm: 1110,
  countingEffPct: 50,
  specActCiMmol: 50,
  sampleVolUl: 100,
});
assert.equal(sa.ok, true);
assert.ok(Math.abs(sa.dpm - 2220) < 1e-9);
assert.ok(Math.abs(sa.fmol - 20) < 1e-9);
assert.ok(Math.abs(sa.concNm - 0.2) < 1e-9);

// Check 3: Scatchard recovers exact Kd=2 nM, Bmax=100 fmol + guards
const pts = [0.5, 1, 2, 4, 8].map((f) => ({
  freeNm: f,
  totalBoundFmol: (100 * f) / (2 + f) + 2 * f,
  nsbFmol: 2 * f,
}));
const sc = computeScatchardLinear(pts);
assert.equal(sc.ok, true);
assert.ok(Math.abs(sc.kdNm - 2) < 1e-9);
assert.ok(Math.abs(sc.bmaxFmol - 100) < 1e-9);
assert.ok(sc.r2 > 0.999999);

assert.equal(computeChengPrusoff({ ic50Nm: 0, radioligandNm: 2, kdNm: 1 }).ok, false);
assert.equal(
  computeScatchardLinear([
    { freeNm: 1, totalBoundFmol: 10, nsbFmol: 1 },
    { freeNm: 2, totalBoundFmol: 11, nsbFmol: 1 },
  ]).ok,
  false,
);

console.log("radioligand-binding-calc: 3/3 checks passed");
