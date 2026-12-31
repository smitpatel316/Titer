// Batch 220 targeted pins: corrected-calcium-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCcaCorrected, computeCcaMeasured } from "../src/lib/corrected-calcium-check-calc";
const a = computeCcaCorrected({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCcaMeasured({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).correctedCalciumMgDl - (9.7)) < 1e-9, String((a as any).correctedCalciumMgDl));
assert.ok(Math.abs((b as any).measuredCalciumMgDl - (8.5)) < 1e-9, String((b as any).measuredCalciumMgDl));
assert.ok(!computeCcaCorrected({ albuminGDl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCcaCorrected({ albuminGDl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCcaCorrected({ albuminGDl: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeCcaMeasured({ albuminGDl: -1 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   corrected-calcium-check-calc tests passed");
