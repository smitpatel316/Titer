// Batch 227 targeted pins: primer-mass-per-reaction-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computePmrMass, computePmrConcentration } from "../src/lib/primer-mass-per-reaction-check-calc";
const a = computePmrMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePmrConcentration({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).primerMassNg - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((a as any).primerMassNg));
assert.ok(Math.abs((b as any).primerConcentrationNgPerUl - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((b as any).primerConcentrationNgPerUl));
assert.ok(!computePmrMass({ primerConcentrationNgPerUl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePmrMass({ primerConcentrationNgPerUl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePmrMass({ primerConcentrationNgPerUl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computePmrConcentration({ primerMassNg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePmrMass({ primerConcentrationNgPerUl: 0 }) as any).primerMassNg, 0, "zero concentration gives zero primer mass");
assert.equal((computePmrConcentration({ primerMassNg: 0 }) as any).primerConcentrationNgPerUl, 0, "zero primer mass gives zero concentration");
assert.ok(!computePmrConcentration({ primerMassNg: 1000000000000, primerVolumeUl: 1 }).ok, "paired inverse domain: implied concentration above cap rejected");
assert.equal((computePmrConcentration({ primerMassNg: (a as any).primerMassNg, primerVolumeUl: 2 }) as any).primerConcentrationNgPerUl, 10, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "20", "display pin");
console.log("ok   primer-mass-per-reaction-check-calc tests passed");
