// Batch 225 targeted pins: percentile-rank-percent-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computePrkPercent, computePrkCountBelow } from "../src/lib/percentile-rank-percent-check-calc";
const a = computePrkPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePrkCountBelow({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percentileRankPercent - (75)) < 1e-9 * Math.max(1, Math.abs(75)), String((a as any).percentileRankPercent));
assert.ok(Math.abs((b as any).countBelow - (45)) < 1e-9 * Math.max(1, Math.abs(45)), String((b as any).countBelow));
assert.ok(!computePrkPercent({ countBelow: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePrkPercent({ countBelow: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePrkPercent({ countBelow: 61 } as never).ok, "invalid bound rejected");
assert.ok(!computePrkCountBelow({ percentileRankPercent: 101 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePrkPercent({ countBelow: 0 }) as any).percentileRankPercent, 0, "zero count below gives zero percentile rank");
assert.ok(!computePrkCountBelow({ percentileRankPercent: 74 }).ok, "non-whole implied count below rejected");
const nearCap = computePrkPercent({ countBelow: 999999999, totalCount: 1000000000 }) as any; assert.ok(nearCap.ok && nearCap.tableData.rows[0][1] !== "100", "percent below 100 must not display as exactly 100");
assert.equal((a as any).tableData.rows[0][1], String(Number((75).toPrecision(15))), "sig-fig display pin");
console.log("ok   percentile-rank-percent-check-calc tests passed");
