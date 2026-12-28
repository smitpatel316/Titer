import assert from "node:assert/strict";
import {
  computeCottrellDiffusion,
  computeCvReversibility,
  computeRandlesSevcik,
} from "../src/lib/cyclic-voltammetry-calc";

// 1. Randles-Ševčík reasonable aqueous diffusion coeff (~1e-6 to 1e-5 cm^2/s)
const rs = computeRandlesSevcik({
  peakCurrentUa: 15, electronsN: 1, areaCm2: 0.0707, concMm: 1, scanRateVs: 0.1,
});
assert.equal(rs.ok, true);
assert.ok(rs.diffusionCm2S > 1e-6 && rs.diffusionCm2S < 2e-5);
assert.equal(computeRandlesSevcik({
  peakCurrentUa: 15, electronsN: 1.5, areaCm2: 0.0707, concMm: 1, scanRateVs: 0.1,
}).ok, false);

// 2. Nernstian reversible couple (59 mV separation, ratio ~1.0)
const rev = computeCvReversibility({ epaMv: 250, epcMv: 191, ipaUa: 15, ipcUa: -14.8, electronsN: 1 });
assert.equal(rev.ok, true);
assert.equal(rev.verdict, "Reversible (Nernstian)");
assert.ok(Math.abs(rev.deltaEpMv - 59) < 1e-12);

// 3. Cottrell D positive & finite
const cot = computeCottrellDiffusion({ slopeUaSqrtS: 10, electronsN: 1, areaCm2: 0.0707, concMm: 1 });
assert.equal(cot.ok, true);
assert.ok(cot.diffusionCm2S > 1e-6 && cot.diffusionCm2S < 2e-5);

console.log("cyclic-voltammetry-calc: 3/3 checks passed");
