// Batch 222 targeted pins: step-count-distance-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeScdDistance, computeScdStride } from "../src/lib/step-count-distance-check-calc";
const a = computeScdDistance({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeScdStride({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).distanceKm - (7.5)) < 1e-9 * Math.max(1, Math.abs(7.5)), String((a as any).distanceKm));
assert.ok(Math.abs((b as any).strideLengthM - (0.75)) < 1e-9 * Math.max(1, Math.abs(0.75)), String((b as any).strideLengthM));
assert.ok(!computeScdDistance({ steps: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeScdDistance({ steps: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeScdDistance({ steps: 1.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeScdStride({ steps: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   step-count-distance-check-calc tests passed");
