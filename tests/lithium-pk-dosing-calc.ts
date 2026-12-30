import assert from "node:assert/strict";
import {
  computeLithiumMaintenanceDose,
  computeLithiumSteadyStateCss,
  computeLithiumZermattenCl,
  parseStrictFinite,
} from "../src/lib/lithium-pk-dosing-calc";

assert.equal(parseStrictFinite("80"), 80);
assert.equal(parseStrictFinite("  "), null);
const cl = computeLithiumZermattenCl({ crclMlMin: 80 });
assert.ok(cl.ok && Math.abs(cl.lithiumClMlMin - 20) < 1e-9 && Math.abs(cl.lithiumClLDay - 28.8) < 1e-9);
const d = computeLithiumMaintenanceDose({ targetCssMeqL: 0.8, lithiumClLDay: 28.8 });
assert.ok(d.ok && d.dailyLi2co3Mg > 840 && d.dailyLi2co3Mg < 860);
const css = computeLithiumSteadyStateCss({ dailyLi2co3Mg: 900, lithiumClLDay: 28.8 });
assert.ok(css.ok && css.predictedCssMeqL > 0.8 && css.predictedCssMeqL < 0.9 && css.therapeuticTier.startsWith("Therapeutic"));
assert.ok(!computeLithiumZermattenCl({ crclMlMin: 0 }).ok);
assert.ok(!computeLithiumSteadyStateCss({ dailyLi2co3Mg: 900, lithiumClLDay: 0 }).ok);
console.log("1/1 lithium-pk-dosing-calc tests passed.");
