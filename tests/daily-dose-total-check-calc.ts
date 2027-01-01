// Batch 222 targeted pins: daily-dose-total-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeDdaTotal, computeDdaPerDose } from "../src/lib/daily-dose-total-check-calc";
const a = computeDdaTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDdaPerDose({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDailyMg - (750.0)) < 1e-9 * Math.max(1, Math.abs(750.0)), String((a as any).totalDailyMg));
assert.ok(Math.abs((b as any).doseMgPerAdministration - (250.0)) < 1e-9 * Math.max(1, Math.abs(250.0)), String((b as any).doseMgPerAdministration));
assert.ok(!computeDdaTotal({ doseMgPerAdministration: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDdaTotal({ doseMgPerAdministration: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDdaTotal({ administrationsPerDay: 2.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeDdaPerDose({ administrationsPerDay: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   daily-dose-total-check-calc tests passed");
