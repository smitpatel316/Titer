// Batch 219 targeted pins: waist-height-ratio-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeWhtRatio, computeWhtMax } from "../src/lib/waist-height-ratio-check-calc";
const a = computeWhtRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeWhtMax({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ratio - (0.45714285714285713)) < 1e-9, String((a as any).ratio));
assert.ok(!computeWhtRatio({ waistCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeWhtRatio({ waistCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeWhtRatio({ waistCm: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   waist-height-ratio-check-calc tests passed");
