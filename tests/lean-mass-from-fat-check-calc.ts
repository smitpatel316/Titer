// Batch 227 targeted pins: lean-mass-from-fat-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeLmfLean, computeLmfFat } from "../src/lib/lean-mass-from-fat-check-calc";
const a = computeLmfLean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeLmfFat({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).leanMassKg - (56)) < 1e-9 * Math.max(1, Math.abs(56)), String((a as any).leanMassKg));
assert.ok(Math.abs((b as any).bodyFatMassKg - (14)) < 1e-9 * Math.max(1, Math.abs(14)), String((b as any).bodyFatMassKg));
assert.ok(!computeLmfLean({ bodyWeightKg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeLmfLean({ bodyWeightKg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeLmfLean({ bodyWeightKg: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeLmfFat({ bodyWeightKg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeLmfLean({ bodyWeightKg: 0, bodyFatMassKg: 0 }) as any).leanMassKg, 0, "zero weight and fat gives zero lean mass");
assert.equal((computeLmfFat({ bodyWeightKg: 70, leanMassKg: 70 }) as any).bodyFatMassKg, 0, "lean mass equal to weight gives zero fat mass");
assert.ok(!computeLmfLean({ bodyWeightKg: 70, bodyFatMassKg: 80 }).ok, "paired domain: fat above weight rejected");
assert.ok(!computeLmfFat({ bodyWeightKg: 70, leanMassKg: 80 }).ok, "paired domain: lean above weight rejected");
assert.equal((computeLmfFat({ bodyWeightKg: 70, leanMassKg: (a as any).leanMassKg }) as any).bodyFatMassKg, 14, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "56", "display pin");
console.log("ok   lean-mass-from-fat-check-calc tests passed");
