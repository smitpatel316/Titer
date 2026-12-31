// Batch 219 targeted pins: pooled-variance-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePlvPooled, computePlvD } from "../src/lib/pooled-variance-check-calc";
const a = computePlvPooled({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePlvD({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).pooledSd - (11.045361017187261)) < 1e-9, String((a as any).pooledSd));
assert.ok(!computePlvPooled({ sd1: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePlvPooled({ sd1: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePlvPooled({ sd1: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   pooled-variance-check-calc tests passed");
