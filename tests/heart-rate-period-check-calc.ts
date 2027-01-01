// Batch 223 targeted pins: heart-rate-period-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeHrpPeriod, computeHrpRate } from "../src/lib/heart-rate-period-check-calc";
const a = computeHrpPeriod({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeHrpRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).periodSeconds - (1)) < 1e-9 * Math.max(1, Math.abs(1)), String((a as any).periodSeconds));
assert.ok(Math.abs((b as any).heartRateBpm - (60)) < 1e-9 * Math.max(1, Math.abs(60)), String((b as any).heartRateBpm));
assert.ok(!computeHrpPeriod({ heartRateBpm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeHrpPeriod({ heartRateBpm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeHrpPeriod({ heartRateBpm: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeHrpRate({ periodSeconds: 0.1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   heart-rate-period-check-calc tests passed");
