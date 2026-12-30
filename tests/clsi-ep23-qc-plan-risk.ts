import assert from "node:assert/strict";
import { computeClsiEp23QcPlanRisk, parseStrictFinite } from "../src/stats/column/clsi-ep23-qc-plan-risk";

assert.equal(parseStrictFinite("10"), 10);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp23QcPlanRisk({ teaPct: 10, biasPct: 1, cvPct: 1.5, patientsPerQcRun: 50, ped: 0.9 });
assert.ok(r.ok && Math.abs(r.sigma - 6) < 1e-9 && Math.abs(r.deltaSeCrit - 4.35) < 1e-9 && r.expectedNuf > 5.5 && r.riskTier.startsWith("High"));
const low = computeClsiEp23QcPlanRisk({ teaPct: 10, biasPct: 1, cvPct: 1.5, patientsPerQcRun: 10, ped: 0.95 });
assert.ok(low.ok && low.riskTier.startsWith("Low"));
assert.ok(!computeClsiEp23QcPlanRisk({ teaPct: 0, biasPct: 1, cvPct: 1.5 }).ok);
assert.ok(!computeClsiEp23QcPlanRisk({ teaPct: 10, biasPct: 1, cvPct: 1.5, ped: 0 }).ok);
console.log("1/1 clsi-ep23-qc-plan-risk tests passed.");
