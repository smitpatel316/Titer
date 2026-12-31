// Batch 221 targeted pins: shock-index-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeShiIndex, computeShiHr } from "../src/lib/shock-index-check-calc";
const a = computeShiIndex({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeShiHr({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).shockIndex - (0.75)) < 1e-9 * Math.max(1, Math.abs(0.75)), String((a as any).shockIndex));
assert.ok(Math.abs((b as any).heartRateBpm - (90.0)) < 1e-9 * Math.max(1, Math.abs(90.0)), String((b as any).heartRateBpm));
assert.ok(!computeShiIndex({ systolicBpMmHg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeShiIndex({ systolicBpMmHg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeShiIndex({ systolicBpMmHg: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeShiHr({ systolicBpMmHg: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   shock-index-check-calc tests passed");
