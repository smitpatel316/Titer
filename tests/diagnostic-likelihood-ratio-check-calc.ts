// Batch 218 targeted pins: diagnostic-likelihood-ratio-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeDlrRatios, computeDlrPosttest } from "../src/lib/diagnostic-likelihood-ratio-check-calc";
const a = computeDlrRatios({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDlrPosttest({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).lrPositive, 18); assert.ok(Math.abs((a as any).lrNegative - 10/95) < 1e-12);
assert.ok(!computeDlrRatios({ sensitivityPct: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDlrRatios({ sensitivityPct: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDlrRatios({ sensitivityPct: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   diagnostic-likelihood-ratio-check-calc tests passed");
