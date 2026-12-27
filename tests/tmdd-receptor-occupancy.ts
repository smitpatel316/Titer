import assert from "node:assert/strict";
import {
  computeReceptorOccupancy,
  computeTargetEngagementDose,
  computeTmddClearance,
} from "../src/lib/tmdd-receptor-occupancy";

// Check 1: Morrison quadratic conservation & target depletion shift vs Langmuir
const ro = computeReceptorOccupancy({ totalDrugNm: 10, totalTargetNm: 5, kdNm: 1 });
assert.equal(ro.ok, true);
assert.ok(Math.abs(ro.freeDrugNm + ro.boundNm - 10) < 1e-12);
assert.ok(ro.roPct < ro.langmuirRoPct, `expected RO ${ro.roPct} < Langmuir ${ro.langmuirRoPct}`);

// Check 2: TMDD clearance decomposition exact
const cl = computeTmddClearance({ concNm: 5, clLinMlDayKg: 3, vmaxNmMlDayKg: 30, kmNm: 5 });
assert.equal(cl.ok, true);
assert.ok(Math.abs(cl.clNonlinear - 3) < 1e-9);
assert.ok(Math.abs(cl.clTotal - 6) < 1e-9);
assert.ok(Math.abs(cl.tmddFractionPct - 50) < 1e-9);
assert.ok(Math.abs(cl.c90SaturationNm - 45) < 1e-9);

// Check 3: Dose projection 90% RO => C_trough = 9*Kd + guards
const d = computeTargetEngagementDose({
  targetRoPct: 90,
  kdNm: 1,
  clTotalMlDayKg: 4,
  intervalDays: 14,
  bodyWeightKg: 70,
  mwKda: 150,
});
assert.equal(d.ok, true);
assert.ok(Math.abs(d.requiredCtroughNm - 9) < 1e-9);
assert.ok(Math.abs(d.requiredCtroughUgMl - 1.35) < 1e-9);

assert.equal(
  computeTargetEngagementDose({
    targetRoPct: 100,
    kdNm: 1,
    clTotalMlDayKg: 4,
    intervalDays: 14,
    bodyWeightKg: 70,
  }).ok,
  false,
);
assert.equal(computeReceptorOccupancy({ totalDrugNm: -1, totalTargetNm: 5, kdNm: 1 }).ok, false);

console.log("tmdd-receptor-occupancy: 3/3 checks passed");
