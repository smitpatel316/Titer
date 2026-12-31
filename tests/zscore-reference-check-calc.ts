// Batch 218 targeted pins: zscore-reference-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeZscZ, computeZscValue } from "../src/lib/zscore-reference-check-calc";
const a = computeZscZ({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeZscValue({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).zScore, 1); assert.ok(Math.abs((a as any).percentile - 84.1345) < 0.01);
assert.ok(!computeZscZ({ value: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeZscZ({ value: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeZscZ({ referenceSd: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   zscore-reference-check-calc tests passed");
