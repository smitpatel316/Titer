// Batch 223 targeted pins: sleep-cycle-duration-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeScyDuration, computeScyCycle } from "../src/lib/sleep-cycle-duration-check-calc";
const a = computeScyDuration({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeScyCycle({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).durationHours - (7.5)) < 1e-9 * Math.max(1, Math.abs(7.5)), String((a as any).durationHours));
assert.ok(Math.abs((b as any).cycleMinutes - (90)) < 1e-9 * Math.max(1, Math.abs(90)), String((b as any).cycleMinutes));
assert.ok(!computeScyDuration({ cycleCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeScyDuration({ cycleCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeScyDuration({ cycleCount: 1.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeScyCycle({ cycleCount: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   sleep-cycle-duration-check-calc tests passed");
