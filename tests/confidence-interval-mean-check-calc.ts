// Batch 219 targeted pins: confidence-interval-mean-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCimCi, computeCimMargin } from "../src/lib/confidence-interval-mean-check-calc";
const a = computeCimCi({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCimMargin({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).lower - (95.1)) < 1e-9, String((a as any).lower));
assert.ok(!computeCimCi({ mean: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCimCi({ mean: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(computeCimCi({ mean: -1 }).ok, "negative mean is valid");
assert.ok(!computeCimCi({ sd: -1 } as never).ok, "negative SD rejected");
console.log("ok   confidence-interval-mean-check-calc tests passed");
