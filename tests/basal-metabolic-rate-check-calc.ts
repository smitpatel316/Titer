// Batch 219 targeted pins: basal-metabolic-rate-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBmrMifflin, computeBmrTdee } from "../src/lib/basal-metabolic-rate-check-calc";
const a = computeBmrMifflin({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBmrTdee({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).bmrKcal - (1648.75)) < 1e-9, String((a as any).bmrKcal));
assert.ok(!computeBmrMifflin({ weightKg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBmrMifflin({ weightKg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBmrMifflin({ weightKg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   basal-metabolic-rate-check-calc tests passed");
