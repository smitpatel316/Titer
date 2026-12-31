// Batch 218 targeted pins: auc-dose-clearance-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeAucFromDose, computeAucClearance } from "../src/lib/auc-dose-clearance-check-calc";
const a = computeAucFromDose({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAucClearance({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).aucMgHPerL, 100);
assert.ok(!computeAucFromDose({ doseMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAucFromDose({ doseMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAucFromDose({ doseMg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   auc-dose-clearance-check-calc tests passed");
