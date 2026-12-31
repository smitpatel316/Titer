// Batch 218 targeted pins: tablet-splitting-dose-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeTabSplitDose, computeTabSupply } from "../src/lib/tablet-splitting-dose-check-calc";
const a = computeTabSplitDose({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeTabSupply({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).deliveredMg, 5); assert.equal((a as any).deviationPct, 0);
assert.ok(!computeTabSplitDose({ tabletMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeTabSplitDose({ tabletMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeTabSplitDose({ tabletMg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   tablet-splitting-dose-check-calc tests passed");
