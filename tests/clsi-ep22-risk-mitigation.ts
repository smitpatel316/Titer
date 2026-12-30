import assert from "node:assert/strict";
import { computeClsiEp22RiskMitigation, parseStrictFinite } from "../src/stats/column/clsi-ep22-risk-mitigation";

assert.equal(parseStrictFinite("4"), 4);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp22RiskMitigation({
  severity: 4,
  occurrence: 4,
  detection: 3,
  occMitigated: 2,
  detMitigated: 2,
});
assert.ok(
  r.ok &&
    r.initialRpn === 48 &&
    r.residualRpn === 16 &&
    Math.abs(r.reductionPct - (32 / 48) * 100) < 1e-9 &&
    r.tier.startsWith("ALARP"),
);
const acc = computeClsiEp22RiskMitigation({ severity: 3, occurrence: 3, detection: 2, occMitigated: 1, detMitigated: 2 });
assert.ok(acc.ok && acc.residualRpn === 6 && acc.tier.startsWith("Acceptable"));
assert.ok(!computeClsiEp22RiskMitigation({ severity: 6, occurrence: 3, detection: 2, occMitigated: 1, detMitigated: 2 }).ok);
assert.ok(!computeClsiEp22RiskMitigation({ severity: 2.5, occurrence: 3, detection: 2, occMitigated: 1, detMitigated: 2 }).ok);
console.log("1/1 clsi-ep22-risk-mitigation tests passed.");
