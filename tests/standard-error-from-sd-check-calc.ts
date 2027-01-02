// Batch 227 targeted pins: standard-error-from-sd-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeSesSe, computeSesSd } from "../src/lib/standard-error-from-sd-check-calc";
const a = computeSesSe({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSesSd({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).standardError - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((a as any).standardError));
assert.ok(Math.abs((b as any).standardDeviation - (12)) < 1e-9 * Math.max(1, Math.abs(12)), String((b as any).standardDeviation));
assert.ok(!computeSesSe({ standardDeviation: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSesSe({ standardDeviation: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSesSe({ standardDeviation: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeSesSd({ standardError: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeSesSe({ standardDeviation: 0 }) as any).standardError, 0, "zero standard deviation gives zero standard error");
assert.equal((computeSesSd({ standardError: 0 }) as any).standardDeviation, 0, "zero standard error gives zero standard deviation");
assert.ok(!computeSesSe({ sampleCount: 0 }).ok, "zero sample count rejected (denominator)");
assert.ok(!computeSesSe({ sampleCount: 2.5 }).ok, "fractional sample count rejected");
assert.equal((computeSesSd({ standardError: (a as any).standardError, sampleCount: 36 }) as any).standardDeviation, 12, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "2", "display pin");
console.log("ok   standard-error-from-sd-check-calc tests passed");
