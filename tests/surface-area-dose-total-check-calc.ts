// Batch 223 targeted pins: surface-area-dose-total-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeSadtTotal, computeSadtPerM2 } from "../src/lib/surface-area-dose-total-check-calc";
const a = computeSadtTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSadtPerM2({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDoseMg - (135)) < 1e-9 * Math.max(1, Math.abs(135)), String((a as any).totalDoseMg));
assert.ok(Math.abs((b as any).doseMgPerM2 - (75)) < 1e-9 * Math.max(1, Math.abs(75)), String((b as any).doseMgPerM2));
assert.ok(!computeSadtTotal({ doseMgPerM2: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSadtTotal({ doseMgPerM2: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSadtTotal({ bodySurfaceAreaM2: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeSadtPerM2({ bodySurfaceAreaM2: 11 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   surface-area-dose-total-check-calc tests passed");
