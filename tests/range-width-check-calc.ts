// Batch 222 targeted pins: range-width-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeRgwWidth, computeRgwMaximum } from "../src/lib/range-width-check-calc";
const a = computeRgwWidth({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRgwMaximum({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rangeWidth - (8.0)) < 1e-9 * Math.max(1, Math.abs(8.0)), String((a as any).rangeWidth));
assert.ok(Math.abs((b as any).maximum - (10.0)) < 1e-9 * Math.max(1, Math.abs(10.0)), String((b as any).maximum));
assert.ok(!computeRgwWidth({ minimum: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRgwWidth({ minimum: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRgwWidth({ minimum: 11 } as never).ok, "invalid bound rejected");
assert.ok(!computeRgwMaximum({ rangeWidth: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   range-width-check-calc tests passed");
