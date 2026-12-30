import assert from "node:assert/strict";
import { computeCochranCOutlierVar, parseCochranGroupsText } from "../src/stats/column/cochran-c-outlier-var";

const p = parseCochranGroupsText("10 11 10 9\n12 11 13 12\n2 10 18 26");
assert.ok(p.ok);
const r = computeCochranCOutlierVar(p);
assert.ok(r.ok && r.maxGroupIndex === 2 && r.cStat > 0.95 && r.pValue < 0.01 && r.balanced);
assert.ok(!parseCochranGroupsText("1 2 3").ok);
assert.ok(!parseCochranGroupsText("1 2\n3 4").ok);
assert.ok(!computeCochranCOutlierVar({ groups: [[5, 5, 5], [6, 6, 6]] }).ok);
console.log("1/1 cochran-c-outlier-var tests passed.");
