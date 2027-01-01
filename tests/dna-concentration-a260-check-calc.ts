// Batch 224 targeted pins: dna-concentration-a260-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeDcaConcentration, computeDcaAbsorbance } from "../src/lib/dna-concentration-a260-check-calc";
const a = computeDcaConcentration({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDcaAbsorbance({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).concentrationUgPerMl - (400)) < 1e-9 * Math.max(1, Math.abs(400)), String((a as any).concentrationUgPerMl));
assert.ok(Math.abs((b as any).absorbance260 - (0.8)) < 1e-9 * Math.max(1, Math.abs(0.8)), String((b as any).absorbance260));
assert.ok(!computeDcaConcentration({ absorbance260: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDcaConcentration({ absorbance260: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDcaConcentration({ absorbance260: -0.1 } as never).ok, "invalid bound rejected");
assert.ok(!computeDcaAbsorbance({ dilutionFactor: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeDcaConcentration({ absorbance260: 0 }) as any).concentrationUgPerMl, 0, "zero absorbance allowed");
assert.equal((computeDcaAbsorbance({ concentrationUgPerMl: 0 }) as any).absorbance260, 0, "zero concentration allowed");
console.log("ok   dna-concentration-a260-check-calc tests passed");
