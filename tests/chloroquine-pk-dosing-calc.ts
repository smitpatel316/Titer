import assert from "node:assert/strict";
import { computeCqMalariaDose, computeCqProphylaxis, computeCqSafetyGate } from "../src/lib/chloroquine-pk-dosing-calc";

const d = computeCqMalariaDose({ weightKg: 65, applyAdultCaps: "yes" });
assert.equal(d.ok, true);
if (d.ok) {
  assert.equal(d.totalBaseMg, 1500);
  assert.equal(d.totalPhosphateSaltMg, 2500);
  assert.equal(d.tablets150MgBaseTotal, 10);
  assert.equal(d.tableData.columns.length, 3);
}

const p = computeCqProphylaxis({ weightKg: 65, travelWeeks: 4 });
assert.equal(p.ok, true);
if (p.ok) {
  assert.equal(p.weeklyBaseMg, 300);
  assert.equal(p.totalDosingWeeks, 9);
  assert.equal(p.totalTablets150MgBase, 18);
}

const s = computeCqSafetyGate({ qtcfMs: 420, cumulativeBaseGrams: 10, suspectedCqResistantFalciparum: "yes", retinalOrPsoriasisRisk: "no" });
assert.equal(s.ok, true);
if (s.ok) assert.ok(s.action.startsWith("SWITCH TO ACT"));

assert.equal(computeCqMalariaDose({ weightKg: 0, applyAdultCaps: "yes" }).ok, false);
console.log("ok   chloroquine-pk-dosing-calc tests passed");
