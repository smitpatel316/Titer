import assert from "node:assert/strict";
import {
  computeCryoFreezeMix,
  computeLyoCake,
  computePostThawRecovery,
} from "../src/lib/cryo-lyo-formulation";

// Check 1: 10% final DMSO 2x freeze mix exact
const cryo = computeCryoFreezeMix({
  cellSuspensionMl: 10,
  targetFinalDmsoPct: 10,
  stockDmsoPct: 100,
});
assert.equal(cryo.ok, true);
assert.ok(Math.abs(cryo.dmsoStockVolMl - 2) < 1e-9);
assert.ok(Math.abs(cryo.baseMediaVolMl - 8) < 1e-9);
assert.ok(Math.abs(cryo.finalTotalVolMl - 20) < 1e-9);

// Check 2: Lyo cake solids & height exact
const lyo = computeLyoCake({
  fillVolMl: 2,
  totalSolidsPctWv: 5,
  vialInnerDiamMm: 16,
  targetReconConcMgMl: 50,
});
assert.equal(lyo.ok, true);
assert.ok(Math.abs(lyo.totalSolidsMg - 100) < 1e-9);
assert.ok(Math.abs(lyo.reconVolMl - 2) < 1e-9);
assert.ok(Math.abs(lyo.cakeHeightMm - 2000 / (Math.PI * 64)) < 1e-9);

// Check 3: Post-thaw viable yield exact + guards
const thaw = computePostThawRecovery({
  cellsFrozen: 1e7,
  cellsRecovered: 8.5e6,
  viabilityPct: 90,
});
assert.equal(thaw.ok, true);
assert.ok(Math.abs(thaw.viableYieldPct - 76.5) < 1e-9);

// Boundary: 2x medium == stock is a valid 1:1 mix (sweep181); above refuses.
assert.equal(
  computeCryoFreezeMix({ cellSuspensionMl: 10, targetFinalDmsoPct: 50, stockDmsoPct: 100 }).ok,
  true,
);
assert.equal(
  computeCryoFreezeMix({ cellSuspensionMl: 10, targetFinalDmsoPct: 60, stockDmsoPct: 100 }).ok,
  false,
);
assert.equal(
  computePostThawRecovery({ cellsFrozen: 1e7, cellsRecovered: 1e6, viabilityPct: 110 }).ok,
  false,
);

console.log("cryo-lyo-formulation: 3/3 checks passed");
