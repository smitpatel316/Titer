// Batch 225 targeted pins: margin-of-error-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeMoeMargin, computeMoeStandardError } from "../src/lib/margin-of-error-check-calc";
const a = computeMoeMargin({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMoeStandardError({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).marginOfError - (4.9)) < 1e-9 * Math.max(1, Math.abs(4.9)), String((a as any).marginOfError));
assert.ok(Math.abs((b as any).standardError - (2.5)) < 1e-9 * Math.max(1, Math.abs(2.5)), String((b as any).standardError));
assert.ok(!computeMoeMargin({ zScore: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMoeMargin({ zScore: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeMoeMargin({ zScore: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeMoeStandardError({ zScore: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeMoeMargin({ zScore: 0 }) as any).marginOfError, 0, "zero z multiplier gives zero margin");
assert.ok(!computeMoeStandardError({ marginOfError: 1000000000000, zScore: 0.001 }).ok, "implied standard error above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((4.9).toPrecision(6))), "sig-fig display pin");
console.log("ok   margin-of-error-check-calc tests passed");
