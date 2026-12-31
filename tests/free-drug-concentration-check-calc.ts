// Batch 221 targeted pins: free-drug-concentration-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeFdcFree, computeFdcTotal } from "../src/lib/free-drug-concentration-check-calc";
const a = computeFdcFree({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeFdcTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).freeConcentration - (5.0)) < 1e-9 * Math.max(1, Math.abs(5.0)), String((a as any).freeConcentration));
assert.ok(Math.abs((b as any).totalConcentration - (100.0)) < 1e-9 * Math.max(1, Math.abs(100.0)), String((b as any).totalConcentration));
assert.ok(!computeFdcFree({ freeFractionPercent: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeFdcFree({ freeFractionPercent: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeFdcFree({ freeFractionPercent: 101 } as never).ok, "invalid bound rejected");
assert.ok(!computeFdcTotal({ freeFractionPercent: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   free-drug-concentration-check-calc tests passed");
