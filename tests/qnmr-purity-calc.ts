import assert from "node:assert/strict";
import {
  computeQnmrPotency,
  computeQnmrPurity,
  computeQnmrRelaxation,
} from "../src/lib/qnmr-purity-calc";

let passed = 0;

// 1. Exact qNMR purity + molar ratio
const p = computeQnmrPurity({
  ix: 2.0,
  istd: 2.0,
  nX: 1,
  nStd: 2,
  mwX: 250,
  mwStd: 100,
  massXMg: 10,
  massStdMg: 2,
  purityStdPct: 99,
});
assert.equal(p.ok, true);
if (p.ok) {
  assert.ok(Math.abs(p.molarRatio - 2.0) < 1e-9);
  assert.ok(Math.abs(p.purityPct - 99.0) < 1e-9);
}
passed++;

// 2. Anhydrous potency + weigh-out mass
const pot = computeQnmrPotency({
  asIsPct: 95,
  waterPct: 3.5,
  solventPct: 1.5,
  targetActiveMg: 10,
});
assert.equal(pot.ok, true);
if (pot.ok) {
  assert.ok(Math.abs(pot.anhydrousPct - 100.0) < 1e-9);
  assert.ok(Math.abs(pot.weighMg - 10 / 0.95) < 1e-9);
}
passed++;

// 3. Ernst angle + 5*T1/7*T1 + strict rejections
const r = computeQnmrRelaxation({ t1Sec: 3, trSec: 17, d1Sec: 15 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.ernstDeg - (180 / Math.PI) * Math.acos(Math.exp(-17 / 3))) < 1e-9);
  assert.ok(Math.abs(r.recoveryPct - 100 * (1 - Math.exp(-5))) < 1e-9);
  assert.equal(r.delay5T1Sec, 15);
  assert.equal(r.delay7T1Sec, 21);
}
assert.equal(computeQnmrPurity({ ix: 0, istd: 1, nX: 1, nStd: 1, mwX: 100, mwStd: 100, massXMg: 1, massStdMg: 1, purityStdPct: 99 }).ok, false);
assert.equal(computeQnmrPotency({ asIsPct: 95, waterPct: 60, solventPct: 40, targetActiveMg: 10 }).ok, false);
assert.equal(computeQnmrRelaxation({ t1Sec: 0, trSec: 5, d1Sec: 15 }).ok, false);
passed++;

console.log(`qnmr-purity-calc: ${passed}/3 checks passed`);
