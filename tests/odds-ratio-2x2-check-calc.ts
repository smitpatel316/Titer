// Batch 219 targeted pins: odds-ratio-2x2-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeOrrOr, computeOrrRisk } from "../src/lib/odds-ratio-2x2-check-calc";
const a = computeOrrOr({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeOrrRisk({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).oddsRatio - (1.7142857142857142)) < 1e-9, String((a as any).oddsRatio));
assert.ok(!computeOrrOr({ a: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeOrrOr({ a: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeOrrOr({ a: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   odds-ratio-2x2-check-calc tests passed");
