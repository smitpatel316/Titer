// Batch 226 targeted pins: slope-rise-run-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeSrrSlope, computeSrrRise } from "../src/lib/slope-rise-run-check-calc";
const a = computeSrrSlope({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSrrRise({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).slopeValue - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((a as any).slopeValue));
assert.ok(Math.abs((b as any).riseValue - (6)) < 1e-9 * Math.max(1, Math.abs(6)), String((b as any).riseValue));
assert.ok(!computeSrrSlope({ riseValue: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSrrSlope({ riseValue: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSrrSlope({ riseValue: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeSrrRise({ slopeValue: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeSrrSlope({ riseValue: 0 }) as any).slopeValue, 0, "zero rise gives zero slope");
assert.equal((computeSrrRise({ slopeValue: 0 }) as any).riseValue, 0, "zero slope gives zero rise");
assert.equal((computeSrrSlope({ riseValue: -6 }) as any).slopeValue, -2, "signed slope");
assert.equal((computeSrrRise({ slopeValue: (a as any).slopeValue, runValue: 3 }) as any).riseValue, 6, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "2", "display pin");
console.log("ok   slope-rise-run-check-calc tests passed");
