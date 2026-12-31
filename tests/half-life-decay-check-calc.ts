// Batch 219 targeted pins: half-life-decay-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeHldRemaining, computeHldTime } from "../src/lib/half-life-decay-check-calc";
const a = computeHldRemaining({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeHldTime({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).remaining - (25)) < 1e-9, String((a as any).remaining));
assert.ok(!computeHldRemaining({ initialAmount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeHldRemaining({ initialAmount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeHldRemaining({ initialAmount: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   half-life-decay-check-calc tests passed");
