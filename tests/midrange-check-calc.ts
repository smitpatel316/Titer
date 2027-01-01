// Batch 222 targeted pins: midrange-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeMidValue, computeMidMaximum } from "../src/lib/midrange-check-calc";
const a = computeMidValue({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMidMaximum({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).midrange - (6.0)) < 1e-9 * Math.max(1, Math.abs(6.0)), String((a as any).midrange));
assert.ok(Math.abs((b as any).maximum - (10.0)) < 1e-9 * Math.max(1, Math.abs(10.0)), String((b as any).maximum));
assert.ok(!computeMidValue({ minimum: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMidValue({ minimum: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeMidValue({ minimum: 11 } as never).ok, "invalid bound rejected");
assert.ok(!computeMidMaximum({ midrange: 1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   midrange-check-calc tests passed");
