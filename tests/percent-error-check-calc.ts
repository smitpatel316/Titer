// Batch 220 targeted pins: percent-error-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePerError, computePerTrue } from "../src/lib/percent-error-check-calc";
const a = computePerError({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePerTrue({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percentError - (-5)) < 1e-9, String((a as any).percentError));
assert.ok(Math.abs((b as any).trueValue - (100)) < 1e-9, String((b as any).trueValue));
assert.ok(!computePerError({ trueValue: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePerError({ trueValue: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePerError({ trueValue: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computePerTrue({ percentError: -100 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   percent-error-check-calc tests passed");
