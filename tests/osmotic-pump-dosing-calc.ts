import assert from "node:assert/strict";
import {
  computeInfusionCss,
  computeOsmoticFill,
  computePumpThermalRate,
} from "../src/lib/osmotic-pump-dosing-calc";

// 1. Osmotic pump fill concentration
const fill = computeOsmoticFill({
  targetDoseMgKgDay: 10, bodyMassG: 25, pumpRateUlHr: 0.25, reservoirUl: 100, nPumps: 10, overfillPct: 15,
});
assert.equal(fill.ok, true);
assert.ok(fill.fillConcMgMl > 40 && fill.fillConcMgMl < 43);
assert.ok(Math.abs(fill.durationDays - 100 / 6) < 1e-9);
assert.equal(computeOsmoticFill({
  targetDoseMgKgDay: 10, bodyMassG: 25, pumpRateUlHr: 0.25, reservoirUl: 100, nPumps: 2.5,
}).ok, false);

// 2. Steady-state Css
const css = computeInfusionCss({ doseRateMgKgDay: 10, clearanceMlMinKg: 10, halfLifeHr: 4 });
assert.equal(css.ok, true);
assert.ok(css.cssNgMl > 690 && css.cssNgMl < 700);
assert.ok(css.t90Hr > 13 && css.t90Hr < 13.5);

// 3. Thermal rate shift
const th = computePumpThermalRate({ nominalRateUlHr: 0.25, nominalTempC: 37, actualTempC: 39, q10: 1.35 });
assert.equal(th.ok, true);
assert.ok(th.adjustedRateUlHr > 0.25 && th.pctShift > 5);

console.log("osmotic-pump-dosing-calc: 3/3 checks passed");
