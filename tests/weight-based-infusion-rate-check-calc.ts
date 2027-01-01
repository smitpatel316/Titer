// Batch 225 targeted pins: weight-based-infusion-rate-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeWbiRate, computeWbiDoseRate } from "../src/lib/weight-based-infusion-rate-check-calc";
const a = computeWbiRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeWbiDoseRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).infusionRateMgPerHour - (21)) < 1e-9 * Math.max(1, Math.abs(21)), String((a as any).infusionRateMgPerHour));
assert.ok(Math.abs((b as any).doseRateMcgPerKgMin - (5)) < 1e-9 * Math.max(1, Math.abs(5)), String((b as any).doseRateMcgPerKgMin));
assert.ok(!computeWbiRate({ doseRateMcgPerKgMin: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeWbiRate({ doseRateMcgPerKgMin: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeWbiRate({ bodyWeightKg: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeWbiDoseRate({ infusionRateMgPerHour: 700000 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeWbiRate({ doseRateMcgPerKgMin: 0 }) as any).infusionRateMgPerHour, 0, "zero dose rate gives zero infusion rate");
assert.ok(!computeWbiDoseRate({ infusionRateMgPerHour: 600000, bodyWeightKg: 1 }).ok, "implied dose rate above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((21).toPrecision(6))), "sig-fig display pin");
console.log("ok   weight-based-infusion-rate-check-calc tests passed");
