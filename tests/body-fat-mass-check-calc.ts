// Batch 226 targeted pins: body-fat-mass-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeBfmMass, computeBfmPercent } from "../src/lib/body-fat-mass-check-calc";
const a = computeBfmMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBfmPercent({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).bodyFatMassKg - (14)) < 1e-9 * Math.max(1, Math.abs(14)), String((a as any).bodyFatMassKg));
assert.ok(Math.abs((b as any).bodyFatPercent - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((b as any).bodyFatPercent));
assert.ok(!computeBfmMass({ bodyFatPercent: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBfmMass({ bodyFatPercent: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBfmMass({ bodyFatPercent: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeBfmPercent({ bodyFatMassKg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeBfmMass({ bodyFatPercent: 0 }) as any).bodyFatMassKg, 0, "zero body fat percent gives zero fat mass");
assert.equal((computeBfmPercent({ bodyFatMassKg: 0 }) as any).bodyFatPercent, 0, "zero fat mass gives zero body fat percent");
const nearCap = computeBfmPercent({ bodyFatMassKg: 9999.99999, bodyWeightKg: 10000 }) as any; assert.ok(nearCap.ok && nearCap.tableData.rows[0][1] !== "100", "percent below 100 must not display as exactly 100");
assert.equal((computeBfmPercent({ bodyFatMassKg: (a as any).bodyFatMassKg, bodyWeightKg: 70 }) as any).bodyFatPercent, 20, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "14", "display pin");
console.log("ok   body-fat-mass-check-calc tests passed");
