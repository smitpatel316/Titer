// Batch 223 targeted pins: hydration-rate-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeHydRate, computeHydTotal } from "../src/lib/hydration-rate-check-calc";
const a = computeHydRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeHydTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rateMlPerHour - (200)) < 1e-9 * Math.max(1, Math.abs(200)), String((a as any).rateMlPerHour));
assert.ok(Math.abs((b as any).totalVolumeMl - (2400)) < 1e-9 * Math.max(1, Math.abs(2400)), String((b as any).totalVolumeMl));
assert.ok(!computeHydRate({ totalVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeHydRate({ totalVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeHydRate({ durationHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeHydTotal({ rateMlPerHour: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   hydration-rate-check-calc tests passed");
