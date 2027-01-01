// Batch 226 targeted pins: exercise-session-total-duration-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeEstTotal, computeEstSessions } from "../src/lib/exercise-session-total-duration-check-calc";
const a = computeEstTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeEstSessions({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDurationMinutes - (540)) < 1e-9 * Math.max(1, Math.abs(540)), String((a as any).totalDurationMinutes));
assert.ok(Math.abs((b as any).sessionCount - (12)) < 1e-9 * Math.max(1, Math.abs(12)), String((b as any).sessionCount));
assert.ok(!computeEstTotal({ sessionCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeEstTotal({ sessionCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeEstTotal({ sessionCount: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeEstSessions({ totalDurationMinutes: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeEstTotal({ sessionCount: 0 }) as any).totalDurationMinutes, 0, "zero sessions gives zero total duration");
assert.equal((computeEstSessions({ totalDurationMinutes: 0 }) as any).sessionCount, 0, "zero total duration gives zero sessions");
assert.ok(!computeEstSessions({ totalDurationMinutes: 550 }).ok, "fractional session count rejected");
const exact = computeEstSessions({ totalDurationMinutes: 1234567, minutesPerSession: 1 }) as any; assert.ok(exact.ok && exact.tableData.rows[0][1] === "1234567", "whole session count displays exactly");
const scaled = computeEstSessions({ totalDurationMinutes: 995902842.501, minutesPerSession: 99.981 }) as any; assert.ok(scaled.ok && scaled.sessionCount === 9960921, "scale-aware whole-count tolerance");
assert.equal((computeEstSessions({ totalDurationMinutes: (a as any).totalDurationMinutes, minutesPerSession: 45 }) as any).sessionCount, 12, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "540", "display pin");
console.log("ok   exercise-session-total-duration-check-calc tests passed");
