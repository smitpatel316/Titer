// Batch 222 targeted pins: culture-media-volume-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeCmvTotal, computeCmvPerWell } from "../src/lib/culture-media-volume-check-calc";
const a = computeCmvTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCmvPerWell({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalVolumeMl - (52.8)) < 1e-9 * Math.max(1, Math.abs(52.8)), String((a as any).totalVolumeMl));
assert.ok(Math.abs((b as any).volumePerWellMl - (2.0)) < 1e-9 * Math.max(1, Math.abs(2.0)), String((b as any).volumePerWellMl));
assert.ok(!computeCmvTotal({ volumePerWellMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCmvTotal({ volumePerWellMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCmvTotal({ wells: 2.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeCmvPerWell({ wells: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   culture-media-volume-check-calc tests passed");
