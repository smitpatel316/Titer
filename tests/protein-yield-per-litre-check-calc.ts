// Batch 225 targeted pins: protein-yield-per-litre-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computePylPerLitre, computePylTotal } from "../src/lib/protein-yield-per-litre-check-calc";
const a = computePylPerLitre({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePylTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).yieldMgPerL - (500)) < 1e-9 * Math.max(1, Math.abs(500)), String((a as any).yieldMgPerL));
assert.ok(Math.abs((b as any).totalProteinMg - (250)) < 1e-9 * Math.max(1, Math.abs(250)), String((b as any).totalProteinMg));
assert.ok(!computePylPerLitre({ totalProteinMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePylPerLitre({ totalProteinMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePylPerLitre({ cultureVolumeL: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computePylTotal({ yieldMgPerL: -5 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePylPerLitre({ totalProteinMg: 0 }) as any).yieldMgPerL, 0, "zero protein gives zero yield");
assert.ok(!computePylTotal({ yieldMgPerL: 1000000000, cultureVolumeL: 2 }).ok, "implied total protein above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((500).toPrecision(6))), "sig-fig display pin");
console.log("ok   protein-yield-per-litre-check-calc tests passed");
