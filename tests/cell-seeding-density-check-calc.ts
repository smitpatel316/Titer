// Batch 221 targeted pins: cell-seeding-density-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCsdCells, computeCsdDensity } from "../src/lib/cell-seeding-density-check-calc";
const a = computeCsdCells({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCsdDensity({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).cellsNeeded - (192000.0)) < 1e-9 * Math.max(1, Math.abs(192000.0)), String((a as any).cellsNeeded));
assert.ok(Math.abs((b as any).seedingDensity - (20000.0)) < 1e-9 * Math.max(1, Math.abs(20000.0)), String((b as any).seedingDensity));
assert.ok(!computeCsdCells({ areaCm2: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCsdCells({ areaCm2: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCsdCells({ areaCm2: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeCsdDensity({ areaCm2: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   cell-seeding-density-check-calc tests passed");
