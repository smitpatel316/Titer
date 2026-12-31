// Batch 218 targeted pins: percent-change-fold-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePcfChange, computePcfReverse } from "../src/lib/percent-change-fold-check-calc";
const a = computePcfChange({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePcfReverse({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).percentChange, 50); assert.equal((a as any).foldChange, 1.5);
assert.ok(!computePcfChange({ baseline: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePcfChange({ baseline: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePcfChange({ baseline: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   percent-change-fold-check-calc tests passed");
