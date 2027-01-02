import assert from "node:assert/strict";
import { computeTqG6pdGate, computeTqProphylaxis, computeTqRadicalCure } from "../src/lib/tafenoquine-pk-dosing-calc";

const r = computeTqRadicalCure({ weightKg: 65, ageYears: 30 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.equal(r.singleDoseMg, 300);
  assert.equal(r.tabletCount, 2);
  assert.equal(r.tableData.columns.length, 3);
}

const ped = computeTqRadicalCure({ weightKg: 15, ageYears: 4 });
assert.equal(ped.ok, true);
if (ped.ok) {
  assert.equal(ped.singleDoseMg, 100);
  assert.equal(ped.tabletCount, 2);
}

const p = computeTqProphylaxis({ travelWeeks: 4 });
assert.equal(p.ok, true);
if (p.ok) {
  assert.equal(p.totalDoses200Mg, 8);
  assert.equal(p.totalTablets100Mg, 16);
}

const g = computeTqG6pdGate({ g6pdActivityPct: 55, pregnantOrBreastfeedingUnknownG6pd: "no", psychosisHistory: "no" });
assert.equal(g.ok, true);
if (g.ok) assert.ok(g.action.startsWith("CONTRAINDICATED"));

assert.equal(computeTqRadicalCure({ weightKg: 8, ageYears: 1 }).ok, false);
console.log("ok   tafenoquine-pk-dosing-calc tests passed");
