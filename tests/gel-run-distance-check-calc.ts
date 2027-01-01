// Batch 224 targeted pins: gel-run-distance-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeGrdDistance, computeGrdRate } from "../src/lib/gel-run-distance-check-calc";
const a = computeGrdDistance({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGrdRate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).distanceMm - (100)) < 1e-9 * Math.max(1, Math.abs(100)), String((a as any).distanceMm));
assert.ok(Math.abs((b as any).rateMmPerMinute - (2.5)) < 1e-9 * Math.max(1, Math.abs(2.5)), String((b as any).rateMmPerMinute));
assert.ok(!computeGrdDistance({ rateMmPerMinute: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGrdDistance({ rateMmPerMinute: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGrdDistance({ rateMmPerMinute: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeGrdRate({ durationMinutes: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeGrdDistance({ rateMmPerMinute: 0 }) as any).distanceMm, 0, "zero rate allowed");
assert.equal((computeGrdRate({ distanceMm: 0 }) as any).rateMmPerMinute, 0, "zero distance allowed");
console.log("ok   gel-run-distance-check-calc tests passed");
