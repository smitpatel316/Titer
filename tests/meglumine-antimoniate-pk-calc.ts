import assert from "node:assert/strict";
import { computeMaOrganGate, computeMaQtcGate, computeMaSbvDose } from "../src/lib/meglumine-antimoniate-pk-calc";

const d = computeMaSbvDose({ indication: "visceral-28d", weightKg: 65, applyWho850MgCap: "no" });
assert.equal(d.ok, true);
if (d.ok) {
  assert.equal(d.dailySbvMg, 1300);
  assert.equal(d.ampoules5MlPerDay, 4);
  assert.equal(d.totalAmpoules, 112);
  assert.equal(d.tableData.columns.length, 3);
}

const cap = computeMaSbvDose({ indication: "cutaneous-20d", weightKg: 65, applyWho850MgCap: "yes" });
assert.equal(cap.ok, true);
if (cap.ok) {
  assert.equal(cap.capHit, true);
  assert.equal(cap.dailySbvMg, 850);
  assert.equal(cap.durationDays, 20);
}

const q = computeMaQtcGate({ qtcfMs: 515, potassiumMmolL: 4.0, magnesiumMgDl: 2.0 });
assert.equal(q.ok, true);
if (q.ok) assert.ok(q.action.startsWith("HOLD"));

const o = computeMaOrganGate({ lipaseXuln: 5.0, altXuln: 1.0, crclMlMin: 90 });
assert.equal(o.ok, true);
if (o.ok) assert.ok(o.action.startsWith("HOLD"));

assert.equal(computeMaSbvDose({ indication: "bad" as never, weightKg: 60, applyWho850MgCap: "no" }).ok, false);
console.log("ok   meglumine-antimoniate-pk-calc tests passed");
