import assert from "node:assert/strict";
import { computeAqSafetyGate, computeAqSupply, computeAqWhoBand } from "../src/lib/amodiaquine-pk-dosing-calc";

const b = computeAqWhoBand({ weightKg: 60 });
assert.equal(b.ok, true);
if (b.ok) {
  assert.equal(b.dailyArtesunateMg, 200);
  assert.equal(b.dailyAmodiaquineBaseMg, 540);
  assert.equal(b.totalTablets3Days, 6);
  assert.equal(b.tableData.columns.length, 3);
}

const s = computeAqSupply({ patientCount: 25, band: "36+", bufferPct: 10 });
assert.equal(s.ok, true);
if (s.ok) assert.equal(s.totalTabletsWithBuffer, 165);

const g = computeAqSafetyGate({ useForProphylaxis: "no", onEfavirenzOrZidovudine: "yes", baselineAltXuln: 1, ancPerUl: 2500 });
assert.equal(g.ok, true);
if (g.ok) assert.ok(g.action.startsWith("AVOID"));

assert.equal(computeAqWhoBand({ weightKg: 3 }).ok, false);
console.log("ok   amodiaquine-pk-dosing-calc tests passed");
