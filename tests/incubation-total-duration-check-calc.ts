// Batch 224 targeted pins: incubation-total-duration-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeItdTotal, computeItdPerCycle } from "../src/lib/incubation-total-duration-check-calc";
const a = computeItdTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeItdPerCycle({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalMinutes - (60)) < 1e-9 * Math.max(1, Math.abs(60)), String((a as any).totalMinutes));
assert.ok(Math.abs((b as any).minutesPerCycle - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((b as any).minutesPerCycle));
assert.ok(!computeItdTotal({ cycleCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeItdTotal({ cycleCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeItdTotal({ minutesPerCycle: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeItdPerCycle({ cycleCount: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeItdTotal({ minutesPerCycle: 0 }) as any).totalMinutes, 0, "zero minutes per cycle allowed");
assert.equal((computeItdPerCycle({ totalMinutes: 0 }) as any).minutesPerCycle, 0, "zero total duration allowed");
console.log("ok   incubation-total-duration-check-calc tests passed");
