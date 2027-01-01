// Batch 225 targeted pins: heart-rate-reserve-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeHrrReserve, computeHrrMaximum } from "../src/lib/heart-rate-reserve-check-calc";
const a = computeHrrReserve({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeHrrMaximum({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).heartRateReserveBpm - (120)) < 1e-9 * Math.max(1, Math.abs(120)), String((a as any).heartRateReserveBpm));
assert.ok(Math.abs((b as any).maxHeartRateBpm - (180)) < 1e-9 * Math.max(1, Math.abs(180)), String((b as any).maxHeartRateBpm));
assert.ok(!computeHrrReserve({ maxHeartRateBpm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeHrrReserve({ maxHeartRateBpm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeHrrReserve({ maxHeartRateBpm: 50 } as never).ok, "invalid bound rejected");
assert.ok(!computeHrrMaximum({ heartRateReserveBpm: 250 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeHrrReserve({ maxHeartRateBpm: 60 }) as any).heartRateReserveBpm, 0, "zero reserve when maximum equals resting");
assert.ok(!computeHrrMaximum({ heartRateReserveBpm: -1 }).ok, "negative reserve rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((120).toPrecision(6))), "sig-fig display pin");
console.log("ok   heart-rate-reserve-check-calc tests passed");
