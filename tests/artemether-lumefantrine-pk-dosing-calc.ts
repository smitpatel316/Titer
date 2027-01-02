import assert from "node:assert/strict";
import { computeAlFoodVomitGate, computeAlQtcDdiGate, computeAlWeightBand } from "../src/lib/artemether-lumefantrine-pk-dosing-calc";

const b = computeAlWeightBand({ weightKg: 20 });
assert.equal(b.ok, true);
if (b.ok) {
  assert.equal(b.tabletsPerDose, 2);
  assert.equal(b.totalTabletsCourse, 12);
  assert.equal(b.tableData.columns.length, 3);
}

const f = computeAlFoodVomitGate({ takenWithFatOrMilk: "yes", vomitedMinutesAfterDose: 30, didVomit: "yes" });
assert.equal(f.ok, true);
if (f.ok) assert.ok(f.action.startsWith("REPEAT FULL DOSE"));

const q = computeAlQtcDdiGate({ strongCyp3a4Inducer: "yes", qtcMs: 420, hypokalemiaOrHypomagnesemia: "no" });
assert.equal(q.ok, true);
if (q.ok) assert.ok(q.action.startsWith("CONTRAINDICATED"));

assert.equal(computeAlWeightBand({ weightKg: 3 }).ok, false);
assert.equal(computeAlQtcDdiGate({ strongCyp3a4Inducer: "bad" as never, qtcMs: 420, hypokalemiaOrHypomagnesemia: "no" }).ok, false);
console.log("ok   artemether-lumefantrine-pk-dosing-calc tests passed");
