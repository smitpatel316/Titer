// Batch 220 targeted pins: weighted-mean-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeWmeMean, computeWmeValue2 } from "../src/lib/weighted-mean-check-calc";
const a = computeWmeMean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeWmeValue2({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).weightedMean - (86)) < 1e-9, String((a as any).weightedMean));
assert.ok(Math.abs((b as any).value2 - (90)) < 1e-9, String((b as any).value2));
assert.ok(!computeWmeMean({ weight1: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeWmeMean({ weight1: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeWmeMean({ weight1: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeWmeValue2({ weight2: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   weighted-mean-check-calc tests passed");
