import assert from "node:assert/strict";
import {
  computeBiliaryClearance,
  computeEhrFractionAuc,
  computeSecondaryPeakRecirc,
} from "../src/lib/pk-biliary-enterohepatic-calc";

const ehr = computeEhrFractionAuc({ fractionBiliary: 0.5, fractionReabsorbed: 0.5 });
assert.ok(ehr.ok && Math.abs(ehr.aucInflationFactor - 4 / 3) < 1e-6);
assert.ok(!computeEhrFractionAuc({ fractionBiliary: 1, fractionReabsorbed: 1 }).ok);

const b = computeBiliaryClearance({ amountBileUg: 20, aucPlasmaUgMinMl: 10, clTotalMlMinKg: 5 });
assert.ok(b.ok && Math.abs(b.clBileMlMinKg - 2) < 1e-6 && Math.abs(b.fractionBiliaryPct - 40) < 1e-6);

const sp = computeSecondaryPeakRecirc({ cMaxPrimary: 100, cMaxSecondary: 25, tSecondaryHr: 8 });
assert.ok(sp.ok && Math.abs(sp.peakRatio - 0.25) < 1e-6);
console.log("1/1 pk-biliary-enterohepatic-calc tests passed.");
