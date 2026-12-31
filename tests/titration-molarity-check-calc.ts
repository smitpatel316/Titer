// Batch 220 targeted pins: titration-molarity-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeTitMolarity, computeTitVolume } from "../src/lib/titration-molarity-check-calc";
const a = computeTitMolarity({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeTitVolume({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).analyteMolarity - (0.125)) < 1e-9, String((a as any).analyteMolarity));
assert.ok(Math.abs((b as any).titrantVolumeMl - (25)) < 1e-9, String((b as any).titrantVolumeMl));
assert.ok(!computeTitMolarity({ analyteVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeTitMolarity({ analyteVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeTitMolarity({ analyteVolumeMl: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeTitVolume({ titrantMolarity: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   titration-molarity-check-calc tests passed");
