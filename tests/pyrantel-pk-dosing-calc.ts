import assert from "node:assert/strict";
import { computePyrAntagGate, computePyrBaseDose, computePyrHouseholdGate } from "../src/lib/pyrantel-pk-dosing-calc";

const d = computePyrBaseDose({ indication: "hookworm", weightKg: 100, suspensionMgBasePerMl: 50 });
assert.equal(d.ok, true);
if (d.ok) {
  assert.equal(d.capHit, true);
  assert.equal(d.cappedBaseMg, 1000);
  assert.equal(d.suspensionMlPerDose, 20);
  assert.equal(d.durationDays, 3);
  assert.equal(d.cumulativeBaseMg, 3000);
  assert.equal(d.tableData.columns.length, 3);
}

const a = computePyrAntagGate({ concomitantPiperazine: "yes", hepaticImpairment: "none", severeAnemiaOrMalnutrition: "no" });
assert.equal(a.ok, true);
if (a.ok) assert.ok(a.action.includes("AVOID"));

const h = computePyrHouseholdGate({ patientAgeYears: 8, pregnant: "no", indication: "enterobiasis", householdMembersCount: 4 });
assert.equal(h.ok, true);
if (h.ok) {
  assert.equal(h.repeatDay, 14);
  assert.equal(h.totalHouseholdDoses, 8);
}

assert.equal(computePyrBaseDose({ indication: "bad" as never, weightKg: 60, suspensionMgBasePerMl: 50 }).ok, false);
assert.equal(computePyrAntagGate({ concomitantPiperazine: "no", hepaticImpairment: "bad" as never, severeAnemiaOrMalnutrition: "no" }).ok, false);
console.log("ok   pyrantel-pk-dosing-calc tests passed");
