import assert from "node:assert/strict";
import { computeEstimatedAverageGlucose, computeGmi, computeIfcc } from "../src/lib/hba1c-eag-gmi-calc";
const e = computeEstimatedAverageGlucose({ hba1cPct: 7 });
assert.ok(e.ok && Math.abs(e.eagMgDl - 154.2) < 1e-9);
const g = computeGmi({ meanGlucoseMgDl: 154 });
assert.ok(g.ok && Math.abs(g.gmiPct - 6.99) < 0.01);
const i = computeIfcc({ hba1cPct: 7 });
assert.ok(i.ok && Math.abs(i.ifccMmolMol - 53) < 0.1);
assert.ok(!computeEstimatedAverageGlucose({ hba1cPct: 30 }).ok);
// Sweep188: eAG must stay positive.
assert.ok(!computeEstimatedAverageGlucose({ hba1cPct: 1 }).ok);
assert.ok(computeEstimatedAverageGlucose({ hba1cPct: 7 }).ok);
console.log("1/1 hba1c-eag-gmi-calc tests passed.");
