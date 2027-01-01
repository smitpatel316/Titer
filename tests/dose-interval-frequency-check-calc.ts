// Batch 222 targeted pins: dose-interval-frequency-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeDifPerDay, computeDifInterval } from "../src/lib/dose-interval-frequency-check-calc";
const a = computeDifPerDay({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDifInterval({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).dosesPerDay - (3.0)) < 1e-9 * Math.max(1, Math.abs(3.0)), String((a as any).dosesPerDay));
assert.ok(Math.abs((b as any).intervalHours - (8.0)) < 1e-9 * Math.max(1, Math.abs(8.0)), String((b as any).intervalHours));
assert.ok(!computeDifPerDay({ intervalHours: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDifPerDay({ intervalHours: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDifPerDay({ intervalHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeDifInterval({ dosesPerDay: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   dose-interval-frequency-check-calc tests passed");
