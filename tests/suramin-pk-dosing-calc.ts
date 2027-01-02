import assert from "node:assert/strict";
import { computeSurOnchoGate, computeSurRenalGate, computeSurStage1Dose } from "../src/lib/suramin-pk-dosing-calc";

const dAdult = computeSurStage1Dose({ weightKg: 65, patientGroup: "adult", vialStrengthMg: 1000 });
assert.equal(dAdult.ok, true);
if (dAdult.ok) {
  assert.equal(dAdult.testDoseMg, 100);
  assert.equal(dAdult.weeklyDoseCappedMg, 1000);
  assert.equal(dAdult.capHit, true);
  assert.equal(dAdult.cumulativeCourseMg, 5100);
  assert.equal(dAdult.vialsPerCourse, 6);
  assert.equal(dAdult.tableData.columns.length, 3);
}

const dPeds = computeSurStage1Dose({ weightKg: 20, patientGroup: "pediatric", vialStrengthMg: 1000 });
assert.equal(dPeds.ok, true);
if (dPeds.ok) {
  assert.equal(dPeds.testDoseMg, 80);
  assert.equal(dPeds.weeklyDoseCappedMg, 400);
  assert.equal(dPeds.capHit, false);
}

const rHold = computeSurRenalGate({ urineProteinGrade: "2plus", cellularCastsPresent: "no", serumCreatinineMgDl: 1.0 });
assert.equal(rHold.ok, true);
if (rHold.ok) {
  assert.equal(rHold.doseModifierPct, 0);
  assert.equal(rHold.tableData.columns.length, 3);
}

const oHold = computeSurOnchoGate({ onchoEndemic: "yes", ivermectinCleared: "no", visualChanges: "no", morningCortisolUgDl: 12 });
assert.equal(oHold.ok, true);
if (oHold.ok) {
  assert.ok(oHold.action.startsWith("HOLD"));
  assert.equal(oHold.tableData.columns.length, 3);
}

assert.equal(computeSurStage1Dose({ weightKg: 60, patientGroup: "invalid" as never, vialStrengthMg: 1000 }).ok, false);
assert.equal(computeSurRenalGate({ urineProteinGrade: "4plus" as never, cellularCastsPresent: "no", serumCreatinineMgDl: 1 }).ok, false);
assert.equal(computeSurOnchoGate({ onchoEndemic: "yes", ivermectinCleared: "maybe" as never, visualChanges: "no", morningCortisolUgDl: 10 }).ok, false);
console.log("ok   suramin-pk-dosing-calc tests passed");
