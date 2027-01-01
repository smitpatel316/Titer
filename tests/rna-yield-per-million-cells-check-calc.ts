// Batch 223 targeted pins: rna-yield-per-million-cells-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeRypYield, computeRypTotal } from "../src/lib/rna-yield-per-million-cells-check-calc";
const a = computeRypYield({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRypTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).yieldUgPerMillionCells - (6)) < 1e-9 * Math.max(1, Math.abs(6)), String((a as any).yieldUgPerMillionCells));
assert.ok(Math.abs((b as any).totalRnaUg - (30)) < 1e-9 * Math.max(1, Math.abs(30)), String((b as any).totalRnaUg));
assert.ok(!computeRypYield({ totalRnaUg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRypYield({ totalRnaUg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRypYield({ cellCountMillion: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeRypTotal({ yieldUgPerMillionCells: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   rna-yield-per-million-cells-check-calc tests passed");
