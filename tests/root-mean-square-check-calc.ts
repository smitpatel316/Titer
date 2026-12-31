// Batch 221 targeted pins: root-mean-square-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeRmsValue, computeRmsValue2 } from "../src/lib/root-mean-square-check-calc";
const a = computeRmsValue({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRmsValue2({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rootMeanSquare - (3.5355339059327378)) < 1e-9 * Math.max(1, Math.abs(3.5355339059327378)), String((a as any).rootMeanSquare));
assert.ok(Math.abs((b as any).value2 - (6.4031242374328485)) < 1e-9 * Math.max(1, Math.abs(6.4031242374328485)), String((b as any).value2));
assert.ok(!computeRmsValue({ value1: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRmsValue({ value1: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRmsValue({ value1: 1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeRmsValue2({ rootMeanSquare: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   root-mean-square-check-calc tests passed");
