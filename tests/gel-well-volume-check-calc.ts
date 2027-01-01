// Batch 223 targeted pins: gel-well-volume-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeGwvTotal, computeGwvPerWell } from "../src/lib/gel-well-volume-check-calc";
const a = computeGwvTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGwvPerWell({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalVolumeUl - (240)) < 1e-9 * Math.max(1, Math.abs(240)), String((a as any).totalVolumeUl));
assert.ok(Math.abs((b as any).volumePerWellUl - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((b as any).volumePerWellUl));
assert.ok(!computeGwvTotal({ wellCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGwvTotal({ wellCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGwvTotal({ wellCount: 2.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeGwvPerWell({ wellCount: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   gel-well-volume-check-calc tests passed");
