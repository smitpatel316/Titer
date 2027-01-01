// Batch 223 targeted pins: cell-suspension-volume-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeCsusVolume, computeCsusConcentration } from "../src/lib/cell-suspension-volume-check-calc";
const a = computeCsusVolume({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCsusConcentration({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).volumeMl - (5)) < 1e-9 * Math.max(1, Math.abs(5)), String((a as any).volumeMl));
assert.ok(Math.abs((b as any).concentrationMillionPerMl - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((b as any).concentrationMillionPerMl));
assert.ok(!computeCsusVolume({ totalCellsMillion: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCsusVolume({ totalCellsMillion: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCsusVolume({ totalCellsMillion: -1 } as never).ok, "invalid bound rejected");
assert.ok(computeCsusVolume({ totalCellsMillion: 0 } as never).ok, "zero total cells allowed");
assert.ok(!computeCsusConcentration({ volumeMl: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   cell-suspension-volume-check-calc tests passed");
