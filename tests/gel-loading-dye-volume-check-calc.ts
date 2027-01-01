// Batch 222 targeted pins: gel-loading-dye-volume-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeGldDye, computeGldSample } from "../src/lib/gel-loading-dye-volume-check-calc";
const a = computeGldDye({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGldSample({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).dyeVolumeUl - (5.0)) < 1e-9 * Math.max(1, Math.abs(5.0)), String((a as any).dyeVolumeUl));
assert.ok(Math.abs((b as any).sampleVolumeUl - (25.0)) < 1e-9 * Math.max(1, Math.abs(25.0)), String((b as any).sampleVolumeUl));
assert.ok(!computeGldDye({ sampleVolumeUl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGldDye({ sampleVolumeUl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGldDye({ dyeFold: 1 } as never).ok, "invalid bound rejected");
assert.ok(!computeGldSample({ dyeFold: 1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   gel-loading-dye-volume-check-calc tests passed");
