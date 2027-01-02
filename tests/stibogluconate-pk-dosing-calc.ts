import assert from "node:assert/strict";
import { computeSsgEcgGate, computeSsgPancreasGate, computeSsgSbvDose } from "../src/lib/stibogluconate-pk-dosing-calc";

const d = computeSsgSbvDose({ indication: "visceral-28d", weightKg: 65, applyWho850MgCap: "no" });
assert.equal(d.ok, true);
if (d.ok) {
  assert.equal(d.finalDailySbvMg, 1300);
  assert.equal(d.dailyVolumeMl, 13);
  assert.equal(d.capHit, false);
  assert.equal(d.tableData.columns.length, 3);
}

const cap = computeSsgSbvDose({ indication: "cutaneous-20d", weightKg: 65, applyWho850MgCap: "yes" });
assert.equal(cap.ok, true);
if (cap.ok) {
  assert.equal(cap.finalDailySbvMg, 850);
  assert.equal(cap.capHit, true);
}

const ecg = computeSsgEcgGate({ qtcMs: 515, tWaveInversionOrStChange: "yes", arrhythmiaPresent: "no" });
assert.equal(ecg.ok, true);
if (ecg.ok) assert.ok(ecg.action.startsWith("HOLD"));

const pan = computeSsgPancreasGate({ amylaseUlnMultiple: 4.5, abdominalPainOrVomiting: "no", altUlnMultiple: 1.2 });
assert.equal(pan.ok, true);
if (pan.ok) assert.ok(pan.action.startsWith("INTERRUPT"));

assert.equal(computeSsgSbvDose({ indication: "bad" as never, weightKg: 60, applyWho850MgCap: "no" }).ok, false);
console.log("ok   stibogluconate-pk-dosing-calc tests passed");
