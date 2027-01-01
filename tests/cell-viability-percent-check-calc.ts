// Batch 224 targeted pins: cell-viability-percent-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeCvpPercent, computeCvpTotal } from "../src/lib/cell-viability-percent-check-calc";
const a = computeCvpPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCvpTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percent - (90)) < 1e-9 * Math.max(1, Math.abs(90)), String((a as any).percent));
assert.ok(Math.abs((b as any).totalCells - (100)) < 1e-9 * Math.max(1, Math.abs(100)), String((b as any).totalCells));
assert.ok(!computeCvpPercent({ viableCells: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCvpPercent({ viableCells: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCvpPercent({ viableCells: 101 } as never).ok, "invalid bound rejected");
assert.ok(!computeCvpTotal({ percent: 70 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCvpPercent({ viableCells: 0 }) as any).percent, 0, "zero viable cells allowed");
assert.ok(!computeCvpTotal({ viableCells: 0, percent: 90 }).ok, "inverse with zero viable cells is undefined");
console.log("ok   cell-viability-percent-check-calc tests passed");
