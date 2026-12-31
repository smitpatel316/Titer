// Batch 221 targeted pins: coefficient-determination-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCodR2, computeCodR } from "../src/lib/coefficient-determination-check-calc";
const a = computeCodR2({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCodR({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rSquared - (0.6400000000000001)) < 1e-9 * Math.max(1, Math.abs(0.6400000000000001)), String((a as any).rSquared));
assert.ok(Math.abs((b as any).correlationR - (0.8)) < 1e-9 * Math.max(1, Math.abs(0.8)), String((b as any).correlationR));
assert.ok(!computeCodR2({ correlationR: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCodR2({ correlationR: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCodR2({ correlationR: 2 } as never).ok, "invalid bound rejected");
assert.ok(!computeCodR({ rSquared: 2 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   coefficient-determination-check-calc tests passed");
