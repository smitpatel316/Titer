// Batch 222 targeted pins: tablet-total-dose-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeTtdTotal, computeTtdStrength } from "../src/lib/tablet-total-dose-check-calc";
const a = computeTtdTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeTtdStrength({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDoseMg - (500.0)) < 1e-9 * Math.max(1, Math.abs(500.0)), String((a as any).totalDoseMg));
assert.ok(Math.abs((b as any).strengthMgPerTablet - (250.0)) < 1e-9 * Math.max(1, Math.abs(250.0)), String((b as any).strengthMgPerTablet));
assert.ok(!computeTtdTotal({ tabletCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeTtdTotal({ tabletCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeTtdTotal({ tabletCount: 1.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeTtdStrength({ tabletCount: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   tablet-total-dose-check-calc tests passed");
