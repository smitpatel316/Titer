// Batch 223 targeted pins: proportion-percent-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computePpcPercent, computePpcTotal } from "../src/lib/proportion-percent-check-calc";
const a = computePpcPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePpcTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percent - (75)) < 1e-9 * Math.max(1, Math.abs(75)), String((a as any).percent));
assert.ok(Math.abs((b as any).totalCount - (60)) < 1e-9 * Math.max(1, Math.abs(60)), String((b as any).totalCount));
assert.ok(!computePpcPercent({ successes: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePpcPercent({ successes: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePpcPercent({ successes: 61 } as never).ok, "invalid bound rejected");
assert.ok(!computePpcTotal({ percent: 70 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   proportion-percent-check-calc tests passed");
