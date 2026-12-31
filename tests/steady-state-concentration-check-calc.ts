// Batch 221 targeted pins: steady-state-concentration-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeSscCss, computeSscRate } from "../src/lib/steady-state-concentration-check-calc";
const a = computeSscCss({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSscRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).cssMgPerL - (2.0)) < 1e-9 * Math.max(1, Math.abs(2.0)), String((a as any).cssMgPerL));
assert.ok(Math.abs((b as any).doseRateMgPerHour - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((b as any).doseRateMgPerHour));
assert.ok(!computeSscCss({ clearanceLPerHour: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSscCss({ clearanceLPerHour: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSscCss({ clearanceLPerHour: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeSscRate({ clearanceLPerHour: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   steady-state-concentration-check-calc tests passed");
