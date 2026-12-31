// Batch 218 targeted pins: oxygenation-index-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeOxySfRatio, computeOxyIndex } from "../src/lib/oxygenation-index-check-calc";
const a = computeOxySfRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeOxyIndex({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).sfRatio, 235);
assert.ok(!computeOxySfRatio({ spo2Pct: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeOxySfRatio({ spo2Pct: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeOxySfRatio({ spo2Pct: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   oxygenation-index-check-calc tests passed");
