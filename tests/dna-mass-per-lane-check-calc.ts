// Batch 226 targeted pins: dna-mass-per-lane-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeDmlMass, computeDmlConcentration } from "../src/lib/dna-mass-per-lane-check-calc";
const a = computeDmlMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDmlConcentration({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).dnaMassNg - (500)) < 1e-9 * Math.max(1, Math.abs(500)), String((a as any).dnaMassNg));
assert.ok(Math.abs((b as any).dnaConcentrationNgPerUl - (50)) < 1e-9 * Math.max(1, Math.abs(50)), String((b as any).dnaConcentrationNgPerUl));
assert.ok(!computeDmlMass({ dnaConcentrationNgPerUl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDmlMass({ dnaConcentrationNgPerUl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDmlMass({ dnaConcentrationNgPerUl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeDmlConcentration({ dnaMassNg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeDmlMass({ dnaConcentrationNgPerUl: 0 }) as any).dnaMassNg, 0, "zero concentration gives zero lane mass");
assert.equal((computeDmlConcentration({ dnaMassNg: 0 }) as any).dnaConcentrationNgPerUl, 0, "zero lane mass gives zero concentration");
assert.equal((computeDmlConcentration({ dnaMassNg: (a as any).dnaMassNg, loadingVolumeUl: 10 }) as any).dnaConcentrationNgPerUl, 50, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "500", "display pin");
console.log("ok   dna-mass-per-lane-check-calc tests passed");
