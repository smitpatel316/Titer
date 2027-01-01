// Batch 224 targeted pins: sample-total-groups-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeStgTotal, computeStgPerGroup } from "../src/lib/sample-total-groups-check-calc";
const a = computeStgTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeStgPerGroup({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalCount - (100)) < 1e-9 * Math.max(1, Math.abs(100)), String((a as any).totalCount));
assert.ok(Math.abs((b as any).perGroupCount - (25)) < 1e-9 * Math.max(1, Math.abs(25)), String((b as any).perGroupCount));
assert.ok(!computeStgTotal({ groupCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeStgTotal({ groupCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeStgTotal({ groupCount: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeStgPerGroup({ totalCount: 101 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeStgTotal({ perGroupCount: 0 }) as any).totalCount, 0, "zero count per group allowed");
assert.equal((computeStgPerGroup({ totalCount: 0 }) as any).perGroupCount, 0, "zero total count allowed");
console.log("ok   sample-total-groups-check-calc tests passed");
