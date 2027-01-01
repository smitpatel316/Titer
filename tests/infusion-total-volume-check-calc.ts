// Batch 223 targeted pins: infusion-total-volume-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeItvTotal, computeItvRate } from "../src/lib/infusion-total-volume-check-calc";
const a = computeItvTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeItvRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalVolumeMl - (200)) < 1e-9 * Math.max(1, Math.abs(200)), String((a as any).totalVolumeMl));
assert.ok(Math.abs((b as any).rateMlPerHour - (25)) < 1e-9 * Math.max(1, Math.abs(25)), String((b as any).rateMlPerHour));
assert.ok(!computeItvTotal({ rateMlPerHour: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeItvTotal({ rateMlPerHour: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeItvTotal({ durationHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeItvRate({ totalVolumeMl: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   infusion-total-volume-check-calc tests passed");
