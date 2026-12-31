// Batch 220 targeted pins: target-heart-rate-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeThrTarget, computeThrIntensity } from "../src/lib/target-heart-rate-check-calc";
const a = computeThrTarget({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeThrIntensity({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).targetHeartRateBpm - (126)) < 1e-9, String((a as any).targetHeartRateBpm));
assert.ok(Math.abs((b as any).intensityPercent - (70)) < 1e-9, String((b as any).intensityPercent));
assert.ok(!computeThrTarget({ ageYears: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeThrTarget({ ageYears: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeThrTarget({ ageYears: 200 } as never).ok, "invalid bound rejected");
assert.ok(!computeThrIntensity({ ageYears: 200 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   target-heart-rate-check-calc tests passed");
