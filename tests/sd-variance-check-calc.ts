// Batch 223 targeted pins: sd-variance-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeSdvVariance, computeSdvSd } from "../src/lib/sd-variance-check-calc";
const a = computeSdvVariance({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSdvSd({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).variance - (9)) < 1e-9 * Math.max(1, Math.abs(9)), String((a as any).variance));
assert.ok(Math.abs((b as any).standardDeviation - (3)) < 1e-9 * Math.max(1, Math.abs(3)), String((b as any).standardDeviation));
assert.ok(!computeSdvVariance({ standardDeviation: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSdvVariance({ standardDeviation: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSdvVariance({ standardDeviation: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeSdvSd({ variance: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   sd-variance-check-calc tests passed");
