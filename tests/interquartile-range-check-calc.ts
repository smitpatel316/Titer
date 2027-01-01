// Batch 222 targeted pins: interquartile-range-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeIqrValue, computeIqrQ3 } from "../src/lib/interquartile-range-check-calc";
const a = computeIqrValue({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeIqrQ3({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).interquartileRange - (4.0)) < 1e-9 * Math.max(1, Math.abs(4.0)), String((a as any).interquartileRange));
assert.ok(Math.abs((b as any).thirdQuartile - (9.0)) < 1e-9 * Math.max(1, Math.abs(9.0)), String((b as any).thirdQuartile));
assert.ok(!computeIqrValue({ firstQuartile: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeIqrValue({ firstQuartile: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeIqrValue({ firstQuartile: 10 } as never).ok, "invalid bound rejected");
assert.ok(!computeIqrQ3({ interquartileRange: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   interquartile-range-check-calc tests passed");
