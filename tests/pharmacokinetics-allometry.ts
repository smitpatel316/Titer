import assert from "node:assert/strict";
import {
  computeAllometricScaling,
  computeFdaHedMrsd,
  computeMabelDose,
  parseStrictFinite,
} from "../src/lib/pharmacokinetics-allometry";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("FDA HED/MRSD matches exact Km ratios for rat and mouse", () => {
  const rat = computeFdaHedMrsd({ species: "rat", noaelMgKg: 37, safetyFactor: 10, humanWeightKg: 60 });
  assert.ok(rat.ok);
  assert.ok(Math.abs(rat.hedMgKg - 6) < 1e-12);
  assert.ok(Math.abs(rat.mrsdMgKg - 0.6) < 1e-12);
  assert.ok(Math.abs(rat.mrsdTotalMg - 36) < 1e-12);

  const mouse = computeFdaHedMrsd({ species: "mouse", noaelMgKg: 37, safetyFactor: 10, humanWeightKg: 60 });
  assert.ok(mouse.ok);
  assert.ok(Math.abs(mouse.hedMgKg - 3) < 1e-12);
});

check("power-law allometry recovers exact 0.75 exponent and 70 kg prediction", () => {
  const pts = [
    { name: "mouse", weightKg: 0.02, value: 10 * Math.pow(0.02, 0.75) },
    { name: "rat", weightKg: 0.25, value: 10 * Math.pow(0.25, 0.75) },
    { name: "dog", weightKg: 10, value: 10 * Math.pow(10, 0.75) },
  ];
  const res = computeAllometricScaling({ speciesPoints: pts, humanWeightKg: 70 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.exponentB - 0.75) < 1e-10);
  assert.ok(Math.abs(res.coefficientA - 10) < 1e-10);
  assert.ok(Math.abs(res.r2 - 1) < 1e-12);
  assert.ok(Math.abs(res.predictedHuman - 10 * Math.pow(70, 0.75)) < 1e-9);
});

check("MABEL dose computes exact target free conc & µg/kg and rejects invalid inputs", () => {
  const m = computeMabelDose({ kdNm: 1, targetRoPct: 10, vdLPerKg: 0.05, mwKda: 150, humanWeightKg: 70 });
  assert.ok(m.ok);
  assert.ok(Math.abs(m.targetConcNm - 1 / 9) < 1e-12);
  assert.ok(Math.abs(m.mabelUgPerKg - (7.5 / 9)) < 1e-12);
  assert.ok(Math.abs(m.totalDoseMg - ((7.5 / 9) * 70) / 1000) < 1e-12);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeMabelDose({ kdNm: 1, targetRoPct: 100, vdLPerKg: 0.05, mwKda: 150 }).ok, false);
  assert.equal(computeFdaHedMrsd({ species: "rat", noaelMgKg: 0 }).ok, false);
  assert.equal(computeAllometricScaling({ speciesPoints: [{ weightKg: 1, value: 1 }, { weightKg: 2, value: 2 }] }).ok, false);
});

console.log(`pharmacokinetics-allometry: ${passed} passed`);
