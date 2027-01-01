// Batch 223 targeted pins: sum-of-squares-mean-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeSsmMean, computeSsmSs } from "../src/lib/sum-of-squares-mean-check-calc";
const a = computeSsmMean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSsmSs({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).meanSquare - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((a as any).meanSquare));
assert.ok(Math.abs((b as any).sumOfSquares - (120)) < 1e-9 * Math.max(1, Math.abs(120)), String((b as any).sumOfSquares));
assert.ok(!computeSsmMean({ sumOfSquares: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSsmMean({ sumOfSquares: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSsmMean({ degreesOfFreedom: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeSsmSs({ meanSquare: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   sum-of-squares-mean-check-calc tests passed");
