import assert from "node:assert/strict";
import { computeQnIvSevere, computeQnOralUncomp, computeQnSafetyGate } from "../src/lib/quinine-pk-dosing-calc";

const iv = computeQnIvSevere({ weightKg: 65, priorQuinineOrMefloquine24h: "no", after48hWithRenalOrSevereDysfunction: "no" });
assert.equal(iv.ok, true);
if (iv.ok) {
  assert.equal(iv.loadingDoseSaltMg, 1300);
  assert.equal(iv.maintenanceDoseSaltMg, 650);
  assert.equal(iv.maintenanceIntervalHours, 8);
  assert.equal(iv.tableData.columns.length, 3);
}

const oral = computeQnOralUncomp({ weightKg: 70, region: "se-asia-7d" });
assert.equal(oral.ok, true);
if (oral.ok) {
  assert.equal(oral.dosePer8hSaltMg, 648);
  assert.equal(oral.totalDoses, 21);
}

const s = computeQnSafetyGate({ bloodGlucoseMgDl: 55, qtcfMs: 430, g6pdOrBlackwaterFever: "no" });
assert.equal(s.ok, true);
if (s.ok) assert.ok(s.action.includes("HYPOGLYCEMIA"));

assert.equal(computeQnIvSevere({ weightKg: 0, priorQuinineOrMefloquine24h: "no", after48hWithRenalOrSevereDysfunction: "no" }).ok, false);
console.log("ok   quinine-pk-dosing-calc tests passed");
