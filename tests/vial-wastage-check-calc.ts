// Batch 218 targeted pins: vial-wastage-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeViaVials, computeViaWasteGate } from "../src/lib/vial-wastage-check-calc";
const a = computeViaVials({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeViaWasteGate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).vialsNeeded, 3); assert.equal((a as any).wasteMg, 100);
assert.ok(!computeViaVials({ doseMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeViaVials({ doseMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeViaVials({ doseMg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   vial-wastage-check-calc tests passed");
