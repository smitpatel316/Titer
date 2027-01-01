// Batch 226 targeted pins: confidence-interval-width-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeCiwWidth, computeCiwUpper } from "../src/lib/confidence-interval-width-check-calc";
const a = computeCiwWidth({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCiwUpper({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).intervalWidth - (5)) < 1e-9 * Math.max(1, Math.abs(5)), String((a as any).intervalWidth));
assert.ok(Math.abs((b as any).upperBound - (12)) < 1e-9 * Math.max(1, Math.abs(12)), String((b as any).upperBound));
assert.ok(!computeCiwWidth({ upperBound: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCiwWidth({ upperBound: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCiwWidth({ upperBound: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeCiwUpper({ lowerBound: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCiwWidth({ upperBound: 7, lowerBound: 7 }) as any).intervalWidth, 0, "equal bounds give zero interval width");
assert.equal((computeCiwUpper({ intervalWidth: 0 }) as any).upperBound, 7, "zero interval width gives upper bound equal to lower bound");
assert.equal((computeCiwUpper({ lowerBound: 7, intervalWidth: (a as any).intervalWidth }) as any).upperBound, 12, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "5", "display pin");
console.log("ok   confidence-interval-width-check-calc tests passed");
