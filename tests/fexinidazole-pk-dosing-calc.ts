import assert from "node:assert/strict";
import { computeFexMealVomitGate, computeFexQtcCsfGate, computeFexTierDose } from "../src/lib/fexinidazole-pk-dosing-calc";

const hi = computeFexTierDose({ weightKg: 55, ageYears: 24 });
assert.equal(hi.ok, true);
if (hi.ok) {
  assert.equal(hi.loadingDailyMg, 1800);
  assert.equal(hi.maintenanceDailyMg, 1200);
  assert.equal(hi.totalTablets600Mg, 24);
  assert.equal(hi.tableData.columns.length, 3);
}

const lo = computeFexTierDose({ weightKg: 25, ageYears: 8 });
assert.equal(lo.ok, true);
if (lo.ok) assert.equal(lo.totalTablets600Mg, 14);

const m = computeFexMealVomitGate({ takenWithSolidMeal: "no", vomitedAfterDose: "no", hoursAfterDoseVomited: 0 });
assert.equal(m.ok, true);
if (m.ok) assert.ok(m.bioavailabilityNote.includes("SUBTHERAPEUTIC"));

const q = computeFexQtcCsfGate({ qtcfMs: 485, csfWbcPerUl: 20, hepaticImpairment: "no" });
assert.equal(q.ok, true);
if (q.ok) assert.ok(q.action.startsWith("CONTRAINDICATED"));

assert.equal(computeFexTierDose({ weightKg: 18, ageYears: 7 }).ok, false);
assert.equal(computeFexTierDose({ weightKg: 22, ageYears: 5 }).ok, false);
console.log("ok   fexinidazole-pk-dosing-calc tests passed");
