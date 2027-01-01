// Batch 222 targeted pins: protein-loading-mass-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computePlmMass, computePlmVolume } from "../src/lib/protein-loading-mass-check-calc";
const a = computePlmMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePlmVolume({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).massUg - (30.0)) < 1e-9 * Math.max(1, Math.abs(30.0)), String((a as any).massUg));
assert.ok(Math.abs((b as any).volumeUl - (15.0)) < 1e-9 * Math.max(1, Math.abs(15.0)), String((b as any).volumeUl));
assert.ok(!computePlmMass({ concentrationMgPerMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePlmMass({ concentrationMgPerMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.equal((computePlmMass({ volumeUl: 0 } as never) as any).massUg, 0, "zero volume allowed (sweep204)");
assert.ok(!computePlmVolume({ concentrationMgPerMl: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   protein-loading-mass-check-calc tests passed");
