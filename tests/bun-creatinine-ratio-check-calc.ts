// Batch 221 targeted pins: bun-creatinine-ratio-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBcrRatio, computeBcrBun } from "../src/lib/bun-creatinine-ratio-check-calc";
const a = computeBcrRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBcrBun({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ratio - (20.0)) < 1e-9 * Math.max(1, Math.abs(20.0)), String((a as any).ratio));
assert.ok(Math.abs((b as any).bunMgDl - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((b as any).bunMgDl));
assert.ok(!computeBcrRatio({ creatinineMgDl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBcrRatio({ creatinineMgDl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBcrRatio({ creatinineMgDl: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeBcrBun({ creatinineMgDl: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   bun-creatinine-ratio-check-calc tests passed");
