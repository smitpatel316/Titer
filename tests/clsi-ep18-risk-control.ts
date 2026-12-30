import assert from "node:assert/strict";
import { computeClsiEp18RiskControl } from "../src/stats/column/clsi-ep18-risk-control";

const r = computeClsiEp18RiskControl({ severity: 4, occurrenceProb: 0.2, harmProb: 0.5, detectionEfficacy: 0.8 });
assert.equal(r.ok, true);
assert.ok(Math.abs(r.baselineRisk - 40) < 1e-9);
assert.ok(Math.abs(r.residualRisk - 8) < 1e-9);
assert.equal(r.tier, "Review / Mitigate");

const okTier = computeClsiEp18RiskControl({ severity: 2, occurrenceProb: 0.1, harmProb: 0.5, detectionEfficacy: 0.6 });
assert.equal(okTier.ok && okTier.tier, "Acceptable");

const hiTier = computeClsiEp18RiskControl({ severity: 5, occurrenceProb: 0.5, harmProb: 0.8, detectionEfficacy: 0.1 });
assert.equal(hiTier.ok && hiTier.tier, "Unacceptable");

assert.equal(computeClsiEp18RiskControl({ severity: 6, occurrenceProb: 0.2, harmProb: 0.5, detectionEfficacy: 0.5 }).ok, false);
assert.equal(computeClsiEp18RiskControl({ severity: 3, occurrenceProb: 0, harmProb: 0.5, detectionEfficacy: 0.5 }).ok, false);
assert.equal(computeClsiEp18RiskControl({ severity: 3, occurrenceProb: 0.2, harmProb: 0.5, detectionEfficacy: 1 }).ok, false);
console.log("ok   clsi-ep18-risk-control tests passed");
