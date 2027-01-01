// Batch 226 targeted pins: protein-intake-per-kg-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computePikPerKg, computePikTotal } from "../src/lib/protein-intake-per-kg-check-calc";
const a = computePikPerKg({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePikTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).proteinGPerKg - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((a as any).proteinGPerKg));
assert.ok(Math.abs((b as any).totalProteinG - (140)) < 1e-9 * Math.max(1, Math.abs(140)), String((b as any).totalProteinG));
assert.ok(!computePikPerKg({ totalProteinG: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePikPerKg({ totalProteinG: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePikPerKg({ totalProteinG: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computePikTotal({ proteinGPerKg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePikPerKg({ totalProteinG: 0 }) as any).proteinGPerKg, 0, "zero total protein gives zero intake per kg");
assert.equal((computePikTotal({ proteinGPerKg: 0 }) as any).totalProteinG, 0, "zero intake per kg gives zero total protein");
assert.equal((computePikTotal({ proteinGPerKg: (a as any).proteinGPerKg, bodyWeightKg: 70 }) as any).totalProteinG, 140, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "2", "display pin");
console.log("ok   protein-intake-per-kg-check-calc tests passed");
