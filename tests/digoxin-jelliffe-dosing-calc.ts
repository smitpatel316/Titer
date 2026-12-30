import assert from "node:assert/strict";
import {
  computeDigoxinClearanceMaintenance,
  computeDigoxinCssPredict,
  computeDigoxinLoadingDose,
  parseStrictFinite,
} from "../src/lib/digoxin-jelliffe-dosing-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const ld = computeDigoxinLoadingDose({ ibwKg: 70, crclMlMin: 60, targetNgMl: 1.0, bioavailability: 0.7 });
assert.ok(ld.ok && Math.abs(ld.vdL - 452) < 1e-6 && Math.abs(ld.totalLoadMcg - 452 / 0.7) < 1e-6);
const mt = computeDigoxinClearanceMaintenance({ ibwKg: 70, crclMlMin: 60, targetCssNgMl: 0.8, bioavailability: 0.7, hasChf: true });
assert.ok(mt.ok && Math.abs(mt.clearanceMlMin - 77.1) < 1e-6);
const css = computeDigoxinCssPredict({ dailyDoseMcg: 125, clearanceMlMin: 77.1, bioavailability: 0.7 });
assert.ok(css.ok && css.predictedCssNgMl > 0.7 && css.predictedCssNgMl < 0.85 && css.rangeStatus.startsWith("HF Target"));
assert.ok(!computeDigoxinLoadingDose({ ibwKg: 0, crclMlMin: 60 }).ok);
assert.ok(!computeDigoxinCssPredict({ dailyDoseMcg: 125, clearanceMlMin: 0 }).ok);
console.log("1/1 digoxin-jelliffe-dosing-calc tests passed.");
