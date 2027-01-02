import assert from "node:assert/strict";
import { computeMbzFoodDdiGate, computeMbzHemeHepGate, computeMbzIndicationDose } from "../src/lib/mebendazole-pk-dosing-calc";

const lum = computeMbzIndicationDose({ indication: "trichuriasis", tabletStrengthMg: 100 });
assert.equal(lum.ok, true);
if (lum.ok) {
  assert.equal(lum.dailyDoseMg, 200);
  assert.equal(lum.cumulativeCourseMg, 600);
  assert.equal(lum.tableData.columns.length, 3);
}

const ech = computeMbzIndicationDose({ indication: "echinococcosis", weightKg: 60, tabletStrengthMg: 500 });
assert.equal(ech.ok, true);
if (ech.ok) {
  assert.equal(ech.dailyDoseMg, 2700);
  assert.equal(ech.dosePerAdminMg, 900);
}

const ddi = computeMbzFoodDdiGate({ mealType: "high-fat", concomitantMetronidazole: "yes", cypModulator: "cimetidine" });
assert.equal(ddi.ok, true);
if (ddi.ok) {
  assert.equal(ddi.relativeBioavailabilityFactor, 6);
  assert.ok(ddi.sjsTenVerdict.includes("CONTRAINDICATED"));
}

const lab = computeMbzHemeHepGate({ altUlnMultiple: 3.5, ancCellsPerUl: 2500, therapyWeeks: 6 });
assert.equal(lab.ok, true);
if (lab.ok) assert.ok(lab.action.startsWith("HOLD"));

assert.equal(computeMbzIndicationDose({ indication: "echinococcosis", tabletStrengthMg: 500 }).ok, false);
assert.equal(computeMbzFoodDdiGate({ mealType: "bad" as never, concomitantMetronidazole: "no", cypModulator: "none" }).ok, false);
console.log("ok   mebendazole-pk-dosing-calc tests passed");
