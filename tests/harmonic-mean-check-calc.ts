// Batch 221 targeted pins: harmonic-mean-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeHmeMean, computeHmeValue2 } from "../src/lib/harmonic-mean-check-calc";
const a = computeHmeMean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeHmeValue2({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).harmonicMean - (6.0)) < 1e-9 * Math.max(1, Math.abs(6.0)), String((a as any).harmonicMean));
assert.ok(Math.abs((b as any).value2 - (12.000000000000004)) < 1e-9 * Math.max(1, Math.abs(12.000000000000004)), String((b as any).value2));
assert.ok(!computeHmeMean({ value1: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeHmeMean({ value1: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeHmeMean({ value1: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeHmeValue2({ value1: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   harmonic-mean-check-calc tests passed");
