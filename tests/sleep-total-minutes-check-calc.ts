// Batch 227 targeted pins: sleep-total-minutes-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeStmTotal, computeStmNights } from "../src/lib/sleep-total-minutes-check-calc";
const a = computeStmTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeStmNights({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalSleepMinutes - (3360)) < 1e-9 * Math.max(1, Math.abs(3360)), String((a as any).totalSleepMinutes));
assert.ok(Math.abs((b as any).nightCount - (7)) < 1e-9 * Math.max(1, Math.abs(7)), String((b as any).nightCount));
assert.ok(!computeStmTotal({ nightCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeStmTotal({ nightCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeStmTotal({ nightCount: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeStmNights({ totalSleepMinutes: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeStmTotal({ nightCount: 0 }) as any).totalSleepMinutes, 0, "zero nights gives zero sleep minutes");
assert.equal((computeStmNights({ totalSleepMinutes: 0 }) as any).nightCount, 0, "zero sleep minutes gives zero nights");
assert.ok(!computeStmNights({ totalSleepMinutes: 3400, minutesPerNight: 480 }).ok, "non-whole night count rejected");
assert.equal((computeStmNights({ totalSleepMinutes: (a as any).totalSleepMinutes, minutesPerNight: 480 }) as any).nightCount, 7, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "3360", "display pin");
console.log("ok   sleep-total-minutes-check-calc tests passed");
