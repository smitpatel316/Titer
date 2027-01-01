// Batch 223 targeted pins: expected-count-proportion-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeEcpExpected, computeEcpProportion } from "../src/lib/expected-count-proportion-check-calc";
const a = computeEcpExpected({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeEcpProportion({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).expectedCount - (50)) < 1e-9 * Math.max(1, Math.abs(50)), String((a as any).expectedCount));
assert.ok(Math.abs((b as any).proportion - (0.25)) < 1e-9 * Math.max(1, Math.abs(0.25)), String((b as any).proportion));
assert.ok(!computeEcpExpected({ totalCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeEcpExpected({ totalCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeEcpExpected({ proportion: 1.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeEcpProportion({ expectedCount: 201 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   expected-count-proportion-check-calc tests passed");
