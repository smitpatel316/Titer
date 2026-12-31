// Batch 220 targeted pins: standard-error-mean-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeSemSem, computeSemSd } from "../src/lib/standard-error-mean-check-calc";
const a = computeSemSem({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSemSd({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).standardError - (3)) < 1e-9, String((a as any).standardError));
assert.ok(Math.abs((b as any).standardDeviation - (15)) < 1e-9, String((b as any).standardDeviation));
assert.ok(!computeSemSem({ sampleSize: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSemSem({ sampleSize: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSemSem({ sampleSize: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeSemSd({ sampleSize: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   standard-error-mean-check-calc tests passed");
