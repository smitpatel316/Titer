// Batch 227 targeted pins: dose-interval-count-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeDicCount, computeDicCourse } from "../src/lib/dose-interval-count-check-calc";
const a = computeDicCount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDicCourse({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).doseCount - (9)) < 1e-9 * Math.max(1, Math.abs(9)), String((a as any).doseCount));
assert.ok(Math.abs((b as any).courseDurationHours - (72)) < 1e-9 * Math.max(1, Math.abs(72)), String((b as any).courseDurationHours));
assert.ok(!computeDicCount({ courseDurationHours: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDicCount({ courseDurationHours: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDicCount({ courseDurationHours: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeDicCourse({ doseCount: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeDicCount({ courseDurationHours: 0 }) as any).doseCount, 0, "zero course gives zero doses");
assert.equal((computeDicCourse({ doseCount: 0 }) as any).courseDurationHours, 0, "zero doses gives zero course duration");
assert.ok(!computeDicCount({ courseDurationHours: 70, doseIntervalHours: 8 }).ok, "non-whole dose count rejected");
assert.equal((computeDicCourse({ doseCount: (a as any).doseCount, doseIntervalHours: 8 }) as any).courseDurationHours, 72, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "9", "display pin");
console.log("ok   dose-interval-count-check-calc tests passed");
