// Batch 223 targeted pins: auc-trapezoid-segment-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeAtsSegment, computeAtsAverage } from "../src/lib/auc-trapezoid-segment-check-calc";
const a = computeAtsSegment({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAtsAverage({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).aucSegment - (8)) < 1e-9 * Math.max(1, Math.abs(8)), String((a as any).aucSegment));
assert.ok(Math.abs((b as any).averageConcentration - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((b as any).averageConcentration));
assert.ok(!computeAtsSegment({ averageConcentration: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAtsSegment({ averageConcentration: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAtsSegment({ timeIntervalHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeAtsAverage({ aucSegment: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   auc-trapezoid-segment-check-calc tests passed");
