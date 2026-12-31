// Batch 221 targeted pins: geometric-mean-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeGmeMean, computeGmeValue2 } from "../src/lib/geometric-mean-check-calc";
const a = computeGmeMean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGmeValue2({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).geometricMean - (6.0)) < 1e-9 * Math.max(1, Math.abs(6.0)), String((a as any).geometricMean));
assert.ok(Math.abs((b as any).value2 - (9.0)) < 1e-9 * Math.max(1, Math.abs(9.0)), String((b as any).value2));
assert.ok(!computeGmeMean({ value1: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGmeMean({ value1: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGmeMean({ value1: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeGmeValue2({ value1: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   geometric-mean-check-calc tests passed");
