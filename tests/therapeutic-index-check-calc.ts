// Batch 220 targeted pins: therapeutic-index-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeThiIndex, computeThiEd50 } from "../src/lib/therapeutic-index-check-calc";
const a = computeThiIndex({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeThiEd50({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).therapeuticIndex - (10)) < 1e-9, String((a as any).therapeuticIndex));
assert.ok(Math.abs((b as any).ed50 - (10)) < 1e-9, String((b as any).ed50));
assert.ok(!computeThiIndex({ ed50: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeThiIndex({ ed50: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeThiIndex({ ed50: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeThiEd50({ therapeuticIndex: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   therapeutic-index-check-calc tests passed");
