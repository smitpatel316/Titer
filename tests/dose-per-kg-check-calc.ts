// Batch 220 targeted pins: dose-per-kg-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeDpkTotal, computeDpkPerKg } from "../src/lib/dose-per-kg-check-calc";
const a = computeDpkTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDpkPerKg({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDoseMg - (1050)) < 1e-9, String((a as any).totalDoseMg));
assert.ok(Math.abs((b as any).doseMgPerKg - (15)) < 1e-9, String((b as any).doseMgPerKg));
assert.ok(!computeDpkTotal({ weightKg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDpkTotal({ weightKg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDpkTotal({ weightKg: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeDpkPerKg({ weightKg: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   dose-per-kg-check-calc tests passed");
