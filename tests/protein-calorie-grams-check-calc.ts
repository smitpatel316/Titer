// Batch 223 targeted pins: protein-calorie-grams-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computePcgGrams, computePcgPercent } from "../src/lib/protein-calorie-grams-check-calc";
const a = computePcgGrams({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePcgPercent({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).proteinGrams - (100)) < 1e-9 * Math.max(1, Math.abs(100)), String((a as any).proteinGrams));
assert.ok(Math.abs((b as any).proteinPercent - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((b as any).proteinPercent));
assert.ok(!computePcgGrams({ totalCaloriesKcal: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePcgGrams({ totalCaloriesKcal: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePcgGrams({ proteinPercent: 101 } as never).ok, "invalid bound rejected");
assert.ok(!computePcgPercent({ proteinGrams: 501 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   protein-calorie-grams-check-calc tests passed");
