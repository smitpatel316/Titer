// Batch 224 targeted pins: sleep-efficiency-percent-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeSepPercent, computeSepInBed } from "../src/lib/sleep-efficiency-percent-check-calc";
const a = computeSepPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSepInBed({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percent - (87.5)) < 1e-9 * Math.max(1, Math.abs(87.5)), String((a as any).percent));
assert.ok(Math.abs((b as any).minutesInBed - (480)) < 1e-9 * Math.max(1, Math.abs(480)), String((b as any).minutesInBed));
assert.ok(!computeSepPercent({ minutesAsleep: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSepPercent({ minutesAsleep: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSepPercent({ minutesAsleep: 481 } as never).ok, "invalid bound rejected");
assert.ok(!computeSepInBed({ percent: 90 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeSepPercent({ minutesAsleep: 0 }) as any).percent, 0, "zero minutes asleep allowed");
assert.ok(!computeSepInBed({ minutesAsleep: 0, percent: 87.5 }).ok, "inverse with zero minutes asleep is undefined");
console.log("ok   sleep-efficiency-percent-check-calc tests passed");
