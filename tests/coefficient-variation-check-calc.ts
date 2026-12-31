// Batch 218 targeted pins: coefficient-variation-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCvvCv, computeCvvSem } from "../src/lib/coefficient-variation-check-calc";
const a = computeCvvCv({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCvvSem({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).cvPct, 5);
assert.ok(!computeCvvCv({ mean: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCvvCv({ mean: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCvvCv({ mean: 0 } as never).ok, "negative/zero-valid rejected");
console.log("ok   coefficient-variation-check-calc tests passed");
