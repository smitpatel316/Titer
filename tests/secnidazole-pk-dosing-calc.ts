import assert from "node:assert/strict";
import { computeSecSafetyDdiGate, computeSecSingleDose, computeSecWindowGate } from "../src/lib/secnidazole-pk-dosing-calc";

const trich = computeSecSingleDose({ indication: "trichomoniasis", patientAgeYears: 25, partnerTreatmentCount: 2 });
assert.equal(trich.ok, true);
if (trich.ok) {
  assert.equal(trich.totalPacketsNeeded, 3);
  assert.equal(trich.tableData.columns.length, 3);
}

const win = computeSecWindowGate({ hoursSinceDose: 24, breastfeeding: "yes", ethanolPlanned: "no" });
assert.equal(win.ok, true);
if (win.ok) {
  assert.equal(win.remainingLactationPumpHours, 72);
  assert.ok(win.lactationVerdict.includes("PUMP & DISCARD"));
}

const saf = computeSecSafetyDdiGate({ nitroimidazoleAllergy: "no", cockayneSyndrome: "yes", recurrentCandidiasisHistory: "no", concomitantWarfarin: "no" });
assert.equal(saf.ok, true);
if (saf.ok) assert.ok(saf.action.startsWith("CONTRAINDICATED"));

assert.equal(computeSecSingleDose({ indication: "bacterial-vaginosis", patientAgeYears: 8, partnerTreatmentCount: 0 }).ok, false);
assert.equal(computeSecSafetyDdiGate({ nitroimidazoleAllergy: "maybe" as never, cockayneSyndrome: "no", recurrentCandidiasisHistory: "no", concomitantWarfarin: "no" }).ok, false);
console.log("ok   secnidazole-pk-dosing-calc tests passed");
