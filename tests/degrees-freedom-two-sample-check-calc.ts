// Batch 224 targeted pins: degrees-freedom-two-sample-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeDftDegrees, computeDftSecond } from "../src/lib/degrees-freedom-two-sample-check-calc";
const a = computeDftDegrees({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDftSecond({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).degreesOfFreedom - (24)) < 1e-9 * Math.max(1, Math.abs(24)), String((a as any).degreesOfFreedom));
assert.ok(Math.abs((b as any).secondSampleSize - (14)) < 1e-9 * Math.max(1, Math.abs(14)), String((b as any).secondSampleSize));
assert.ok(!computeDftDegrees({ firstSampleSize: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDftDegrees({ firstSampleSize: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDftDegrees({ firstSampleSize: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeDftSecond({ degreesOfFreedom: 5 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeDftDegrees({ firstSampleSize: 1, secondSampleSize: 1 }) as any).degreesOfFreedom, 0, "zero degrees of freedom allowed");
assert.equal((computeDftSecond({ degreesOfFreedom: 0, firstSampleSize: 1 }) as any).secondSampleSize, 1, "inverse at zero degrees of freedom allowed");
console.log("ok   degrees-freedom-two-sample-check-calc tests passed");
