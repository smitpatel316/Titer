// Batch 224 targeted pins: water-intake-per-kg-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeWipPerKg, computeWipTotal } from "../src/lib/water-intake-per-kg-check-calc";
const a = computeWipPerKg({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeWipTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).waterMlPerKg - (30)) < 1e-9 * Math.max(1, Math.abs(30)), String((a as any).waterMlPerKg));
assert.ok(Math.abs((b as any).totalWaterMl - (2100)) < 1e-9 * Math.max(1, Math.abs(2100)), String((b as any).totalWaterMl));
assert.ok(!computeWipPerKg({ totalWaterMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeWipPerKg({ totalWaterMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeWipPerKg({ bodyWeightKg: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeWipTotal({ waterMlPerKg: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeWipPerKg({ totalWaterMl: 0 }) as any).waterMlPerKg, 0, "zero total water allowed");
assert.equal((computeWipTotal({ waterMlPerKg: 0 }) as any).totalWaterMl, 0, "zero intake per kg allowed");
console.log("ok   water-intake-per-kg-check-calc tests passed");
