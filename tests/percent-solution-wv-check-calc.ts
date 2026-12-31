// Batch 219 targeted pins: percent-solution-wv-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePswMgMl, computePswGrams } from "../src/lib/percent-solution-wv-check-calc";
const a = computePswMgMl({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePswGrams({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).mgPerMl - (50)) < 1e-9, String((a as any).mgPerMl));
assert.ok(!computePswMgMl({ percentWv: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePswMgMl({ percentWv: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePswMgMl({ percentWv: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   percent-solution-wv-check-calc tests passed");
