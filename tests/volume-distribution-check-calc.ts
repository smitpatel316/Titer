// Batch 224 targeted pins: volume-distribution-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeVodVolume, computeVodConcentration } from "../src/lib/volume-distribution-check-calc";
const a = computeVodVolume({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeVodConcentration({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).volumeLiters - (50)) < 1e-9 * Math.max(1, Math.abs(50)), String((a as any).volumeLiters));
assert.ok(Math.abs((b as any).concentrationMgPerL - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((b as any).concentrationMgPerL));
assert.ok(!computeVodVolume({ doseMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeVodVolume({ doseMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeVodVolume({ concentrationMgPerL: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeVodConcentration({ volumeLiters: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeVodVolume({ doseMg: 0 }) as any).volumeLiters, 0, "zero dose allowed");
assert.equal((computeVodConcentration({ doseMg: 0 }) as any).concentrationMgPerL, 0, "zero dose allowed in inverse");
console.log("ok   volume-distribution-check-calc tests passed");
