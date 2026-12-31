// Batch 219 targeted pins: ideal-body-weight-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeIbwDevine, computeIbwAdjusted } from "../src/lib/ideal-body-weight-check-calc";
const a = computeIbwDevine({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeIbwAdjusted({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).idealKg - (70.46456692913386)) < 1e-9, String((a as any).idealKg));
assert.ok(!computeIbwDevine({ heightCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeIbwDevine({ heightCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeIbwDevine({ heightCm: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   ideal-body-weight-check-calc tests passed");
