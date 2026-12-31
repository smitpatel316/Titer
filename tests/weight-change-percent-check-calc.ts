// Batch 221 targeted pins: weight-change-percent-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeWcpPercent, computeWcpFinal } from "../src/lib/weight-change-percent-check-calc";
const a = computeWcpPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeWcpFinal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).changePercent - (-5.0)) < 1e-9 * Math.max(1, Math.abs(-5.0)), String((a as any).changePercent));
assert.ok(Math.abs((b as any).finalWeightKg - (76.0)) < 1e-9 * Math.max(1, Math.abs(76.0)), String((b as any).finalWeightKg));
assert.ok(!computeWcpPercent({ initialWeightKg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeWcpPercent({ initialWeightKg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeWcpPercent({ initialWeightKg: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeWcpFinal({ changePercent: -100 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   weight-change-percent-check-calc tests passed");
