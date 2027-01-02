// Batch 227 targeted pins: centrifuge-tube-count-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeCtcCount, computeCtcTotal } from "../src/lib/centrifuge-tube-count-check-calc";
const a = computeCtcCount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCtcTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).tubeCount - (6)) < 1e-9 * Math.max(1, Math.abs(6)), String((a as any).tubeCount));
assert.ok(Math.abs((b as any).totalSampleMl - (300)) < 1e-9 * Math.max(1, Math.abs(300)), String((b as any).totalSampleMl));
assert.ok(!computeCtcCount({ totalSampleMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCtcCount({ totalSampleMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCtcCount({ totalSampleMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeCtcTotal({ tubeCount: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCtcCount({ totalSampleMl: 0 }) as any).tubeCount, 0, "zero total volume gives zero tubes");
assert.equal((computeCtcTotal({ tubeCount: 0 }) as any).totalSampleMl, 0, "zero tubes gives zero total volume");
assert.ok(!computeCtcCount({ totalSampleMl: 310, volumePerTubeMl: 50 }).ok, "non-whole tube count rejected");
assert.ok(!computeCtcTotal({ tubeCount: 2.5 }).ok, "fractional tube count rejected");
assert.equal((computeCtcTotal({ tubeCount: (a as any).tubeCount, volumePerTubeMl: 50 }) as any).totalSampleMl, 300, "paired inverse domain");
assert.equal((computeCtcCount({ totalSampleMl: 999999900000, volumePerTubeMl: 100000 }) as any).tableData.rows[0][1], "9999999", "whole count displays exactly, not 6-sig-fig rounded");
assert.equal((a as any).tableData.rows[0][1], "6", "display pin");
console.log("ok   centrifuge-tube-count-check-calc tests passed");
