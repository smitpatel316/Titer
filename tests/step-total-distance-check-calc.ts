// Batch 227 targeted pins: step-total-distance-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeStpDistance, computeStpCount } from "../src/lib/step-total-distance-check-calc";
const a = computeStpDistance({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeStpCount({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalDistanceM - (7500)) < 1e-9 * Math.max(1, Math.abs(7500)), String((a as any).totalDistanceM));
assert.ok(Math.abs((b as any).stepCount - (10000)) < 1e-9 * Math.max(1, Math.abs(10000)), String((b as any).stepCount));
assert.ok(!computeStpDistance({ stepCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeStpDistance({ stepCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeStpDistance({ stepCount: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeStpCount({ totalDistanceM: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeStpDistance({ stepCount: 0 }) as any).totalDistanceM, 0, "zero steps gives zero distance");
assert.equal((computeStpCount({ totalDistanceM: 0 }) as any).stepCount, 0, "zero distance gives zero steps");
assert.ok(!computeStpCount({ totalDistanceM: 7501, strideLengthM: 0.75 }).ok, "non-whole step count rejected");
assert.equal((computeStpCount({ totalDistanceM: (a as any).totalDistanceM, strideLengthM: 0.75 }) as any).stepCount, 10000, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "7500", "display pin");
console.log("ok   step-total-distance-check-calc tests passed");
