// Batch 220 targeted pins: extraction-ratio-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeExrRatio, computeExrOutlet } from "../src/lib/extraction-ratio-check-calc";
const a = computeExrRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeExrOutlet({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).extractionRatio - (0.6)) < 1e-9, String((a as any).extractionRatio));
assert.ok(Math.abs((b as any).outletConcentration - (40)) < 1e-9, String((b as any).outletConcentration));
assert.ok(!computeExrRatio({ inletConcentration: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeExrRatio({ inletConcentration: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeExrRatio({ inletConcentration: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeExrOutlet({ extractionRatio: 1.5 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   extraction-ratio-check-calc tests passed");
