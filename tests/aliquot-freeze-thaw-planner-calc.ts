// Batch 218 targeted pins: aliquot-freeze-thaw-planner defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeAliPlan, computeAliThawGate } from "../src/lib/aliquot-freeze-thaw-planner-calc";
const a = computeAliPlan({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAliThawGate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).aliquotCount, 18);
assert.ok(!computeAliPlan({ totalMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAliPlan({ totalMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAliPlan({ totalMl: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   aliquot-freeze-thaw-planner-calc tests passed");
