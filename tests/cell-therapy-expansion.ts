import assert from "node:assert/strict";
import {
  computeCarTDoseHarvest,
  computeCellExpansion,
  computeEtCoCulture,
} from "../src/lib/cell-therapy-expansion";

// Check 1: 8x growth over 72h => exact 3.0 doublings, 24.0 h doubling time
const exp = computeCellExpansion({ initialCells: 1e6, finalCells: 8e6, elapsedHours: 72 });
assert.equal(exp.ok, true);
assert.ok(Math.abs(exp.populationDoublings - 3) < 1e-9);
assert.ok(Math.abs(exp.doublingTimeHours - 24) < 1e-9);

// Check 2: CAR-T release dose exact
const dose = computeCarTDoseHarvest({
  totalViableCells: 5e8,
  carPositivePct: 40,
  targetCarCellsPerKg: 2e6,
  patientWeightKg: 70,
});
assert.equal(dose.ok, true);
assert.ok(Math.abs(dose.totalCarPositiveCells - 2e8) < 1e-3);
assert.ok(Math.abs(dose.requiredCarCells - 1.4e8) < 1e-3);
assert.equal(dose.meetsReleaseDose, true);

// Check 3: E:T co-culture volumes exact + guards
const et = computeEtCoCulture({
  targetCellsPerWell: 1e4,
  etRatio: 5,
  wells: 12,
  effectorConcPerMl: 1e6,
});
assert.equal(et.ok, true);
assert.ok(Math.abs(et.effectorVolPerWellUl - 50) < 1e-9);
assert.ok(Math.abs(et.totalEffectorVolMl - 0.6) < 1e-9);

assert.equal(
  computeCellExpansion({ initialCells: 5e6, finalCells: 4e6, elapsedHours: 24 }).ok,
  false,
);
assert.equal(
  computeCarTDoseHarvest({
    totalViableCells: 1e8,
    carPositivePct: 120,
    targetCarCellsPerKg: 1e6,
    patientWeightKg: 70,
  }).ok,
  false,
);

console.log("cell-therapy-expansion: 3/3 checks passed");
