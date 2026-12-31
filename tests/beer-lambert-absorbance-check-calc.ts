// Batch 220 targeted pins: beer-lambert-absorbance-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBlaAbs, computeBlaConc } from "../src/lib/beer-lambert-absorbance-check-calc";
const a = computeBlaAbs({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBlaConc({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).absorbance - (0.5)) < 1e-9, String((a as any).absorbance));
assert.ok(Math.abs((b as any).concentrationM - (5e-05)) < 1e-9, String((b as any).concentrationM));
assert.ok(!computeBlaAbs({ pathLengthCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBlaAbs({ pathLengthCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBlaAbs({ pathLengthCm: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeBlaConc({ pathLengthCm: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   beer-lambert-absorbance-check-calc tests passed");
