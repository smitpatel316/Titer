// Batch 225 targeted pins: t-statistic-mean-difference-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeTsmStatistic, computeTsmDifference } from "../src/lib/t-statistic-mean-difference-check-calc";
const a = computeTsmStatistic({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeTsmDifference({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).tStatistic - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((a as any).tStatistic));
assert.ok(Math.abs((b as any).meanDifference - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((b as any).meanDifference));
assert.ok(!computeTsmStatistic({ meanDifference: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeTsmStatistic({ meanDifference: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeTsmStatistic({ standardError: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeTsmDifference({ tStatistic: 1000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeTsmStatistic({ meanDifference: 0 }) as any).tStatistic, 0, "zero mean difference gives zero t statistic");
assert.equal((computeTsmStatistic({ meanDifference: -2 }) as any).tStatistic, -4, "negative mean difference gives negative t statistic");
assert.equal((a as any).tableData.rows[0][1], String(Number((4).toPrecision(6))), "sig-fig display pin");
console.log("ok   t-statistic-mean-difference-check-calc tests passed");
