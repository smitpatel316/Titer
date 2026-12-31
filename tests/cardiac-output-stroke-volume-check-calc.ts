// Batch 220 targeted pins: cardiac-output-stroke-volume-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCosOutput, computeCosStroke } from "../src/lib/cardiac-output-stroke-volume-check-calc";
const a = computeCosOutput({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCosStroke({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).cardiacOutputLMin - (5.04)) < 1e-9, String((a as any).cardiacOutputLMin));
assert.ok(Math.abs((b as any).strokeVolumeMl - (70)) < 1e-9, String((b as any).strokeVolumeMl));
assert.ok(!computeCosOutput({ heartRateBpm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCosOutput({ heartRateBpm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCosOutput({ heartRateBpm: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeCosStroke({ heartRateBpm: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   cardiac-output-stroke-volume-check-calc tests passed");
