// Batch 224 targeted pins: peak-trough-ratio-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computePtrRatio, computePtrTrough } from "../src/lib/peak-trough-ratio-check-calc";
const a = computePtrRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePtrTrough({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ratio - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((a as any).ratio));
assert.ok(Math.abs((b as any).troughConcentration - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((b as any).troughConcentration));
assert.ok(!computePtrRatio({ peakConcentration: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePtrRatio({ peakConcentration: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePtrRatio({ troughConcentration: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computePtrTrough({ ratio: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePtrRatio({ peakConcentration: 0 }) as any).ratio, 0, "zero peak allowed");
assert.ok(!computePtrTrough({ peakConcentration: 0, ratio: 4 }).ok, "inverse with zero peak and positive ratio is undefined");
console.log("ok   peak-trough-ratio-check-calc tests passed");
