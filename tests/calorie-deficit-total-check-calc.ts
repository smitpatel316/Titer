// Batch 226 targeted pins: calorie-deficit-total-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeCdtTotal, computeCdtDays } from "../src/lib/calorie-deficit-total-check-calc";
const a = computeCdtTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCdtDays({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDeficitKcal - (7000)) < 1e-9 * Math.max(1, Math.abs(7000)), String((a as any).totalDeficitKcal));
assert.ok(Math.abs((b as any).dayCount - (14)) < 1e-9 * Math.max(1, Math.abs(14)), String((b as any).dayCount));
assert.ok(!computeCdtTotal({ dailyDeficitKcal: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCdtTotal({ dailyDeficitKcal: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCdtTotal({ dailyDeficitKcal: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeCdtDays({ totalDeficitKcal: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCdtTotal({ dayCount: 0 }) as any).totalDeficitKcal, 0, "zero days gives zero total deficit");
assert.equal((computeCdtDays({ totalDeficitKcal: 0 }) as any).dayCount, 0, "zero total deficit gives zero days");
assert.ok(!computeCdtDays({ totalDeficitKcal: 7200 }).ok, "fractional day count rejected");
const exact = computeCdtDays({ totalDeficitKcal: 1234567, dailyDeficitKcal: 1 }) as any; assert.ok(exact.ok && exact.tableData.rows[0][1] === "1234567", "whole day count displays exactly");
assert.equal((computeCdtDays({ totalDeficitKcal: (a as any).totalDeficitKcal, dailyDeficitKcal: 500 }) as any).dayCount, 14, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "7000", "display pin");
console.log("ok   calorie-deficit-total-check-calc tests passed");
