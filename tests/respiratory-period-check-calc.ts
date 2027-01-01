// Batch 222 targeted pins: respiratory-period-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeRpePeriod, computeRpeRate } from "../src/lib/respiratory-period-check-calc";
const a = computeRpePeriod({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRpeRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).periodSeconds - (4.0)) < 1e-9 * Math.max(1, Math.abs(4.0)), String((a as any).periodSeconds));
assert.ok(Math.abs((b as any).ratePerMin - (15.0)) < 1e-9 * Math.max(1, Math.abs(15.0)), String((b as any).ratePerMin));
assert.ok(!computeRpePeriod({ ratePerMin: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRpePeriod({ ratePerMin: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRpePeriod({ ratePerMin: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeRpeRate({ periodSeconds: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   respiratory-period-check-calc tests passed");
