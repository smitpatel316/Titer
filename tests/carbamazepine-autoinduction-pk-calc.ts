import assert from "node:assert/strict";
import {
  computeCbzInitialVsInducedCl,
  computeCbzMaintenanceDose,
  computeCbzSteadyStateCss,
  parseStrictFinite,
} from "../src/lib/carbamazepine-autoinduction-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const cl = computeCbzInitialVsInducedCl({ weightKg: 70, coInducer: false });
assert.ok(cl.ok && Math.abs(cl.inducedClLHr - 4.48) < 1e-9 && cl.inducedHalfLifeHr < cl.initialHalfLifeHr);
const mt = computeCbzMaintenanceDose({ targetCssMgL: 8, clearanceLHr: 4.48, bioavailability: 0.8 });
assert.ok(mt.ok && Math.abs(mt.dailyDoseMg - 1075.2) < 1e-6);
const css = computeCbzSteadyStateCss({ dailyDoseMg: 1000, clearanceLHr: 4.48, bioavailability: 0.8 });
assert.ok(css.ok && css.predictedCssMgL > 7.4 && css.predictedCssMgL < 7.5 && css.rangeStatus.startsWith("Therapeutic"));
assert.ok(!computeCbzInitialVsInducedCl({ weightKg: 0 }).ok);
assert.ok(!computeCbzSteadyStateCss({ dailyDoseMg: 1000, clearanceLHr: 0 }).ok);
console.log("1/1 carbamazepine-autoinduction-pk-calc tests passed.");
