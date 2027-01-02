import assert from "node:assert/strict";
import { computeNicCestodeDose, computeNicCounselGate, computeNicCysticercosisGate } from "../src/lib/niclosamide-pk-dosing-calc";

const d = computeNicCestodeDose({ species: "hymenolepis-nana", weightKg: 25, patientGroup: "pediatric" });
assert.equal(d.ok, true);
if (d.ok) {
  assert.equal(d.day1DoseMg, 1000);
  assert.equal(d.followUpDailyMg, 500);
  assert.equal(d.totalDays, 7);
  assert.equal(d.cumulativeMg, 4000);
  assert.equal(d.totalTablets500Mg, 8);
  assert.equal(d.tableData.columns.length, 3);
}

const g = computeNicCysticercosisGate({ suspectedTaeniaSolium: "yes", neurocysticercosisSymptoms: "no", purgativePlannedAt2h: "no" });
assert.equal(g.ok, true);
if (g.ok) assert.ok(g.action.includes("PURGATIVE"));

const c = computeNicCounselGate({ patientAgeYears: 5, ableToChewTablets: "no", ethanolDuringTreatment: "no" });
assert.equal(c.ok, true);
if (c.ok) assert.ok(c.administrationMethod.includes("Crush"));

assert.equal(computeNicCestodeDose({ species: "taenia-saginata", weightKg: 8, patientGroup: "pediatric" }).ok, false);
assert.equal(computeNicCestodeDose({ species: "bad" as never, weightKg: 60, patientGroup: "adult" }).ok, false);
console.log("ok   niclosamide-pk-dosing-calc tests passed");
