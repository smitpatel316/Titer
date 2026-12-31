// Batch 221 targeted pins: urine-output-rate-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeUorRate, computeUorVolume } from "../src/lib/urine-output-rate-check-calc";
const a = computeUorRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeUorVolume({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rateMlKgH - (1.0)) < 1e-9 * Math.max(1, Math.abs(1.0)), String((a as any).rateMlKgH));
assert.ok(Math.abs((b as any).urineVolumeMl - (720)) < 1e-9 * Math.max(1, Math.abs(720)), String((b as any).urineVolumeMl));
assert.ok(!computeUorRate({ hours: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeUorRate({ hours: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeUorRate({ hours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeUorVolume({ hours: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   urine-output-rate-check-calc tests passed");
