import assert from "node:assert/strict";
import { computeMel10dDose, computeMelEncephGate, computeMelSteroidPlan } from "../src/lib/melarsoprol-pk-dosing-calc";

const dCap = computeMel10dDose({ weightKg: 90 });
assert.equal(dCap.ok, true);
if (dCap.ok) {
  assert.equal(dCap.capHit, true);
  assert.equal(dCap.dailyDoseMg, 180);
  assert.equal(dCap.dailyVolumeMl, 5);
  assert.equal(dCap.ampoules5MlNeeded, 10);
  assert.equal(dCap.tableData.columns.length, 3);
}

const s = computeMelSteroidPlan({ weightKg: 65 });
assert.equal(s.ok, true);
if (s.ok) {
  assert.equal(s.days1To9DailyMg, 40);
  assert.equal(s.day10Mg, 40);
  assert.equal(s.day11Mg, 30);
  assert.equal(s.day12Mg, 20);
  assert.equal(s.day13Mg, 10);
}

const e = computeMelEncephGate({ encephalopathySigns: "yes", ivExtravasationOrPhlebitis: "no", g6pdDeficiencyOrHemolysis: "no" });
assert.equal(e.ok, true);
if (e.ok) assert.ok(e.action.startsWith("EMERGENCY HOLD"));

assert.equal(computeMel10dDose({ weightKg: 0 }).ok, false);
assert.equal(computeMelEncephGate({ encephalopathySigns: "bad" as never, ivExtravasationOrPhlebitis: "no", g6pdDeficiencyOrHemolysis: "no" }).ok, false);
console.log("ok   melarsoprol-pk-dosing-calc tests passed");
