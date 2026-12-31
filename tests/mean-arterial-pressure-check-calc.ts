// Batch 218 targeted pins: mean-arterial-pressure-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeMapCalc, computeMapShockIndex } from "../src/lib/mean-arterial-pressure-check-calc";
const a = computeMapCalc({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMapShockIndex({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).mapMmHg - 93.3333333) < 1e-6);
assert.ok(!computeMapCalc({ systolicMmHg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMapCalc({ systolicMmHg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeMapCalc({ systolicMmHg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   mean-arterial-pressure-check-calc tests passed");
