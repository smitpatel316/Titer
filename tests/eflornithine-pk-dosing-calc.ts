import assert from "node:assert/strict";
import { computeEflHatDose, computeEflHemeNeuroGate, computeEflRenalGate } from "../src/lib/eflornithine-pk-dosing-calc";

const nect = computeEflHatDose({ regimen: "nect", weightKg: 60, vialGrams: 20 });
assert.equal(nect.ok, true);
if (nect.ok) {
  assert.equal(nect.dosePerInfusionMg, 12000);
  assert.equal(nect.totalInfusions, 14);
  assert.equal(nect.cumulativeCourseGrams, 168);
  assert.equal(nect.vialsPerCourse, 9);
  assert.equal(nect.tableData.columns.length, 3);
}

const ren = computeEflRenalGate({ crclMlMin: 40, baselineInfusionMg: 12000 });
assert.equal(ren.ok, true);
if (ren.ok) {
  assert.equal(ren.doseScalePct, null);
  assert.equal(ren.adjustedInfusionMg, null);
}

const hn = computeEflHemeNeuroGate({ ancCellsPerUl: 800, plateletsKPerUl: 150, seizuresObserved: "no", hearingLossObserved: "no" });
assert.equal(hn.ok, true);
if (hn.ok) assert.ok(hn.action.startsWith("INTERRUPT"));

assert.equal(computeEflHatDose({ regimen: "bad" as never, weightKg: 60, vialGrams: 20 }).ok, false);
assert.equal(computeEflRenalGate({ crclMlMin: -5, baselineInfusionMg: 10000 }).ok, false);
console.log("ok   eflornithine-pk-dosing-calc tests passed");
