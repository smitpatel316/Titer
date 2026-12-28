/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeAucTargetDose,
  computeEgfrCkdEpi,
  computeRenalDoseAdjust,
} from "../src/lib/renal-gfr-dose-adjust-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("2021 CKD-EPI eGFR and Cockcroft-Gault CrCl", () => {
  const male = computeEgfrCkdEpi({ scrMgDl: 1.2, ageYears: 55, sex: "male", weightKg: 75 });
  assert.ok(male.ok);
  assert.ok(male.egfrMlMin173 > 65 && male.egfrMlMin173 < 78);
  assert.ok(male.cockcroftGaultMlMin !== null && male.cockcroftGaultMlMin > 65);

  const badSex = computeEgfrCkdEpi({ scrMgDl: 1.0, ageYears: 40, sex: "x" as "male" });
  assert.ok(!badSex.ok && badSex.error.includes("sex"));
});

check("Dettli renal dose adjustment and AUC24/MIC target dosing", () => {
  const adj = computeRenalDoseAdjust({
    normalDoseMg: 500,
    normalIntervalHr: 12,
    feUnchanged: 0.8,
    patientClcrMlMin: 50,
    normalClcrMlMin: 100,
  });
  assert.ok(adj.ok);
  assert.ok(Math.abs(adj.dettliQ - 0.6) < 1e-9);
  assert.ok(Math.abs(adj.reducedDoseMg - 300) < 1e-9);
  assert.ok(Math.abs(adj.extendedIntervalHr - 20) < 1e-9);

  const auc = computeAucTargetDose({ clLHr: 3.5, targetAuc24: 400, micMgL: 1 });
  assert.ok(auc.ok && auc.dailyDoseMg === 1400 && auc.aucOverMic === 400);
});

console.log(`\n${passed}/${passed} checks passed.`);
