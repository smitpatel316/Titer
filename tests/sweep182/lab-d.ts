// Sweep 182 lane D pins (UNRUN by lane author; code-reading only).
import assert from "node:assert/strict";
import { computeQnmrPotency, computeQnmrPurity, computeQnmrRelaxation } from "../../src/lib/qnmr-purity-calc";
import { computeCdMre, computeCdRatio222To208, computeHelixScholtzBaldwin } from "../../src/lib/cd-ellipticity-calc";
import { computeHitCalling, computeSsmd, computeZPrime } from "../../src/lib/hts-zprime-ssmd";

// qNMR: purity >100% and fractional proton counts refused; valid case intact
assert.equal(computeQnmrPurity({ ix: 4, istd: 2, nX: 1, nStd: 2, mwX: 250, mwStd: 100, massXMg: 10, massStdMg: 2, purityStdPct: 99 }).ok, false);
assert.equal(computeQnmrPurity({ ix: 2, istd: 2, nX: 0.5, nStd: 2, mwX: 250, mwStd: 100, massXMg: 10, massStdMg: 2, purityStdPct: 99 }).ok, false);
assert.equal(computeQnmrPurity({ ix: 1e308, istd: 1, nX: 1, nStd: 1, mwX: 1e308, mwStd: 1, massXMg: 1, massStdMg: 1, purityStdPct: 99 }).ok, false);
// potency mass balance: 95% as-is + 50% volatiles cannot give 190% anhydrous
assert.equal(computeQnmrPotency({ asIsPct: 95, waterPct: 30, solventPct: 20, targetActiveMg: 10 }).ok, false);
assert.equal(computeQnmrPotency({ asIsPct: 95, waterPct: 3.5, solventPct: 1.5, targetActiveMg: 10 }).ok, true);
// relaxation: d1 > TR impossible (old default TR 5 / d1 15); d1 <= TR ok
assert.equal(computeQnmrRelaxation({ t1Sec: 3, trSec: 5, d1Sec: 15 }).ok, false);
assert.equal(computeQnmrRelaxation({ t1Sec: 3, trSec: 17, d1Sec: 15 }).ok, true);
assert.equal(computeQnmrRelaxation({ t1Sec: 1e308, trSec: 17, d1Sec: 15 }).ok, false);

// CD: fractional residues, per-residue delta-epsilon label, helix reference
// ordering at extreme temperature, positive-band ratio, HT 0
assert.equal(computeCdMre({ thetaMdeg: -22, mwDa: 11000, nResidues: 100.5, concMgMl: 0.1, pathCm: 0.1 }).ok, false);
const mre = computeCdMre({ thetaMdeg: -22, mwDa: 11000, nResidues: 100, concMgMl: 0.1, pathCm: 0.1 });
assert.equal(mre.ok, true);
if (mre.ok) assert.ok(mre.tableData.rows.some((r) => String(r[0]).includes("per residue")));
assert.equal(computeHelixScholtzBaldwin({ mre222: -20000, nResidues: 100, tempC: 1000 }).ok, false);
assert.equal(computeHelixScholtzBaldwin({ mre222: -20000, nResidues: 100.5, tempC: 25 }).ok, false);
assert.equal(computeCdRatio222To208({ theta222: 21, theta208: 20, htVoltageV: 420 }).ok, false);
assert.equal(computeCdRatio222To208({ theta222: -21, theta208: -20, htVoltageV: 0 }).ok, false);
assert.equal(computeCdRatio222To208({ theta222: -21, theta208: -20, htVoltageV: 420 }).ok, true);

// HTS: identical wells are not 100% hits; MAD=0 outlier still a robust hit;
// invalid direction refused instead of silently treated as "low"
const identical = computeHitCalling([10, 10, 10, 10], 3, "high");
assert.equal(identical.ok, true);
if (identical.ok) { assert.equal(identical.classicalHits, 0); assert.equal(identical.robustHits, 0); }
const mad0 = computeHitCalling([10, 10, 10, 10, 10, 10, 10, 10, 10, 42], 3, "high");
assert.equal(mad0.ok, true);
if (mad0.ok) assert.equal(mad0.robustHits, 1);
// @ts-expect-error runtime enum validation
assert.equal(computeHitCalling([1, 2, 3, 4], 3, "sideways").ok, false);

// Signal window uses high-signal SD: inhibition layout (pos low, sdPos small)
// must not inflate SW; S/B null for negative (background-subtracted) means
const inhib = computeZPrime([11, 9, 10, 12, 8], [110, 90, 100, 120, 80]);
assert.equal(inhib.ok, true);
if (inhib.ok) {
  const sdHigh = Math.sqrt(250);
  const expectedSw = (90 - 3 * (Math.sqrt(2.5) + sdHigh)) / sdHigh;
  assert.ok(Math.abs(inhib.signalWindow - expectedSw) < 1e-9);
}
const negMeans = computeZPrime([-11, -9, -10, -12, -8], [-101, -99, -100, -102, -98]);
assert.equal(negMeans.ok, true);
if (negMeans.ok) assert.equal(negMeans.sToB, null);

// Scale invariance at large magnitudes (no Infinity/NaN leakage, SSMD not 0)
const big = computeSsmd([1.02e200, 0.98e200, 1.0e200, 1.01e200, 0.99e200], [0.11e200, 0.09e200, 0.10e200, 0.12e200, 0.08e200]);
assert.equal(big.ok, true);
if (big.ok) assert.ok(Math.abs(big.ssmd - 90 / Math.sqrt(5)) < 1e-6);
const bigZ = computeZPrime([1.02e200, 0.98e200, 1.0e200, 1.01e200, 0.99e200], [0.11e200, 0.09e200, 0.10e200, 0.12e200, 0.08e200]);
assert.equal(bigZ.ok, true);
if (bigZ.ok) assert.ok(Number.isFinite(bigZ.zPrime) && bigZ.zPrime > 0.5);

console.log("sweep182 lab-d pins: all assertions passed");
