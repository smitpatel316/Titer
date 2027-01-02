import assert from "node:assert/strict";
import { computeTnzAlcoholGate, computeTnzIndicationDose, computeTnzOrganGate } from "../src/lib/tinidazole-pk-dosing-calc";

// Adult regimen does NOT require weight (ignores stale/missing weight cleanly)
const a = computeTnzIndicationDose({ indication: "intestinal-amebiasis", patientGroup: "adult", tabletStrengthMg: 500 });
assert.equal(a.ok, true);
if (a.ok) {
  assert.equal(a.dailyDoseMg, 2000);
  assert.equal(a.durationDays, 3);
  assert.equal(a.cumulativeCourseMg, 6000);
  assert.equal(a.tableData.columns.length, 3);
}

// Pediatric cap hit at 50 kg -> 2500 uncapped, 2000 capped
const pCap = computeTnzIndicationDose({ indication: "amebic-liver-abscess", patientGroup: "pediatric", weightKg: 50, tabletStrengthMg: 500 });
assert.equal(pCap.ok, true);
if (pCap.ok) {
  assert.equal(pCap.capHit, true);
  assert.equal(pCap.dailyDoseMg, 2000);
  assert.equal(pCap.durationDays, 5);
}

const alc = computeTnzAlcoholGate({ hoursSinceLastDose: 24, ethanolPlanned: "yes", warfarinOrLithium: "yes", strongCyp3a4Inducer: "no" });
assert.equal(alc.ok, true);
if (alc.ok) {
  assert.equal(alc.remainingAbstinenceHours, 48);
  assert.ok(alc.disulfiramAction.includes("AVOID ETHANOL"));
}

const org = computeTnzOrganGate({ onHemodialysis: "yes", childPugh: "C", scheduledDailyDoseMg: 2000 });
assert.equal(org.ok, true);
if (org.ok) {
  assert.equal(org.supplementalPostHdMg, 1000);
  assert.ok(org.hepaticVerdict.includes("CAUTION"));
}

assert.equal(computeTnzIndicationDose({ indication: "giardiasis", patientGroup: "pediatric", tabletStrengthMg: 500 }).ok, false);
assert.equal(computeTnzIndicationDose({ indication: "bad" as never, patientGroup: "adult", tabletStrengthMg: 500 }).ok, false);
assert.equal(computeTnzOrganGate({ onHemodialysis: "yes", childPugh: "D" as never, scheduledDailyDoseMg: 2000 }).ok, false);
console.log("ok   tinidazole-pk-dosing-calc tests passed");
