// Batch 223 targeted pins: percent-remaining-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computePrcPercent, computePrcRemaining } from "../src/lib/percent-remaining-check-calc";
const a = computePrcPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePrcRemaining({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percentRemaining - (15)) < 1e-9 * Math.max(1, Math.abs(15)), String((a as any).percentRemaining));
assert.ok(Math.abs((b as any).remainingAmount - (30)) < 1e-9 * Math.max(1, Math.abs(30)), String((b as any).remainingAmount));
assert.ok(!computePrcPercent({ remainingAmount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePrcPercent({ remainingAmount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePrcPercent({ remainingAmount: 201 } as never).ok, "invalid bound rejected");
assert.ok(!computePrcRemaining({ percentRemaining: 101 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   percent-remaining-check-calc tests passed");
