import assert from "node:assert/strict";
import {
  computeChargeLadder,
  computeMsAdducts,
  computePpmError,
} from "../src/lib/maldi-ms-adduct-calc";

let passed = 0;

// 1. Exact ESI charge-state ladder z=1..6 (pos & neg)
const pos = computeChargeLadder({ neutralMassDa: 1000, polarity: "positive" });
const neg = computeChargeLadder({ neutralMassDa: 1000, polarity: "negative" });
assert.equal(pos.ok && neg.ok, true);
if (pos.ok && neg.ok) {
  assert.equal(pos.rows.length, 6);
  assert.ok(Math.abs(pos.rows[0].mz - 1001.007276) < 1e-6);
  assert.ok(Math.abs(pos.rows[1].mz - (1000 + 2 * 1.007276) / 2) < 1e-6);
  assert.ok(Math.abs(neg.rows[0].mz - 998.992724) < 1e-6);
}
passed++;

// 2. Exact 8 common adducts
const add = computeMsAdducts({ neutralMassDa: 500 });
assert.equal(add.ok, true);
if (add.ok) {
  assert.equal(add.adducts.length, 8);
  assert.ok(Math.abs(add.adducts[1].mz - 522.989218) < 1e-6);
  assert.ok(Math.abs(add.adducts[4].mz - 1001.007276) < 1e-6);
}
passed++;

// 3. Exact ppm error + strict rejections
const ppm = computePpmError({ obsMz: 1000.005, theoMz: 1000.0 });
assert.equal(ppm.ok, true);
if (ppm.ok) {
  assert.ok(Math.abs(ppm.ppmError - 5.0) < 1e-9);
  assert.equal(ppm.tier, "High-Res Pass (≤5 ppm)");
}
assert.equal(computeChargeLadder({ neutralMassDa: 0, polarity: "positive" }).ok, false);
assert.equal(computeChargeLadder({ neutralMassDa: 2, polarity: "negative" }).ok, false);
assert.equal(computePpmError({ obsMz: 1000, theoMz: 0 }).ok, false);
passed++;

console.log(`maldi-ms-adduct-calc: ${passed}/3 checks passed`);
