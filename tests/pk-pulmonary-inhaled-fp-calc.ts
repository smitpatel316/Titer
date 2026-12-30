import assert from "node:assert/strict";
import {
  computeFineParticleDose,
  computeLungDepositedDose,
  computePulmonaryAbsorptionSplit,
} from "../src/lib/pk-pulmonary-inhaled-fp-calc";

const f = computeFineParticleDose({ emittedDoseUg: 100, fpfPct: 40 });
assert.ok(f.ok && Math.abs(f.fineParticleDoseUg - 40) < 1e-6);

const l = computeLungDepositedDose({ emittedDoseUg: 100, lungDepositionPct: 30, bodyWeightKg: 60 });
assert.ok(l.ok && Math.abs(l.lungDepositedUg - 30) < 1e-6 && Math.abs(l.lddPerKgUg - 0.5) < 1e-6);

const s = computePulmonaryAbsorptionSplit({ lungDepositedUg: 30, swallowedUg: 70, fLung: 1.0, fOral: 0.1 });
assert.ok(s.ok && Math.abs(s.totalSystemicUg - 37) < 1e-6 && s.pulmonarySharePct > 80);
assert.ok(!computeFineParticleDose({ emittedDoseUg: 100, fpfPct: 120 }).ok);
console.log("1/1 pk-pulmonary-inhaled-fp-calc tests passed.");
