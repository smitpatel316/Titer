// Batch 219 targeted pins: drop-factor-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeDrpDrops, computeDrpRate } from "../src/lib/drop-factor-check-calc";
const a = computeDrpDrops({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDrpRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).dropsPerMin - (41.666666666666664)) < 1e-9, String((a as any).dropsPerMin));
assert.ok(!computeDrpDrops({ volumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDrpDrops({ volumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDrpDrops({ volumeMl: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   drop-factor-check-calc tests passed");
