// Batch 219 targeted pins: agar-plate-colony-count-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeAgcCfu, computeAgcColonies } from "../src/lib/agar-plate-colony-count-check-calc";
const a = computeAgcCfu({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAgcColonies({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).cfuPerMl - (8500000)) < 1e-9, String((a as any).cfuPerMl));
assert.ok(!computeAgcCfu({ colonies: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAgcCfu({ colonies: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAgcCfu({ colonies: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   agar-plate-colony-count-check-calc tests passed");
