import assert from "node:assert/strict";
import { computeDecFilariaDose, computeDecLoaloaGate, computeDecOnchoUrineGate } from "../src/lib/diethylcarbamazine-pk-dosing-calc";

const d = computeDecFilariaDose({ indication: "lymphatic-filariasis-12d", weightKg: 65, tabletStrengthMg: 50 });
assert.equal(d.ok, true);
if (d.ok) {
  assert.equal(d.dailyDoseMg, 390);
  assert.equal(d.cumulativeCourseMg, 4680);
  assert.equal(d.tableData.columns.length, 3);
}

const loa = computeDecLoaloaGate({ loaLoaMfPerMl: 12000, centralAfricaExposure: "yes" });
assert.equal(loa.ok, true);
if (loa.ok) assert.ok(loa.action.startsWith("CONTRAINDICATED"));

const onc = computeDecOnchoUrineGate({ onchocerciasisCoInfection: "yes", urinePh: 6.5, crclMlMin: 90 });
assert.equal(onc.ok, true);
if (onc.ok) assert.ok(onc.action.startsWith("CONTRAINDICATED"));

assert.equal(computeDecFilariaDose({ indication: "bad" as never, weightKg: 60, tabletStrengthMg: 50 }).ok, false);
assert.equal(computeDecOnchoUrineGate({ onchocerciasisCoInfection: "no", urinePh: 12, crclMlMin: 80 }).ok, false);
console.log("ok   diethylcarbamazine-pk-dosing-calc tests passed");
