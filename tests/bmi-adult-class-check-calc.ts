// Batch 218 targeted pins: bmi-adult-class-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBmiCalc, computeBmiHealthyRange } from "../src/lib/bmi-adult-class-check-calc";
const a = computeBmiCalc({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBmiHealthyRange({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).bmi - 22.857142857) < 1e-9);
assert.ok(!computeBmiCalc({ weightKg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBmiCalc({ weightKg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBmiCalc({ weightKg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   bmi-adult-class-check-calc tests passed");
