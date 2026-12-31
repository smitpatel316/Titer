// Batch 219 targeted pins: solute-molarity-mass-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeSmmMass, computeSmmMolarity } from "../src/lib/solute-molarity-mass-check-calc";
const a = computeSmmMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSmmMolarity({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).massG - (5.844)) < 1e-9, String((a as any).massG));
assert.ok(!computeSmmMass({ molarityMolL: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSmmMass({ molarityMolL: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSmmMass({ molarityMolL: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   solute-molarity-mass-check-calc tests passed");
