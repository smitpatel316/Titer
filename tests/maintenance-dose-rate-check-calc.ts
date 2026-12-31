// Batch 219 targeted pins: maintenance-dose-rate-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeMdrRate, computeMdrTarget } from "../src/lib/maintenance-dose-rate-check-calc";
const a = computeMdrRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMdrTarget({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rateMgH - (50)) < 1e-9, String((a as any).rateMgH));
assert.ok(!computeMdrRate({ clearanceLh: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMdrRate({ clearanceLh: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeMdrRate({ clearanceLh: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   maintenance-dose-rate-check-calc tests passed");
