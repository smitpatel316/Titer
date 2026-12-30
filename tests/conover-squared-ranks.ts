import assert from "node:assert/strict";
import { computeConoverSquaredRanks, parseConoverGroupsText } from "../src/stats/grouped/conover-squared-ranks";

const p = parseConoverGroupsText("10 10.1 9.9 10.2 9.8 10\n1 5 10 15 20 25");
assert.ok(p.ok);
const r = computeConoverSquaredRanks(p);
assert.ok(r.ok && r.kGroups === 2 && r.statT > 5 && r.pValue < 0.05 && !r.homogeneous);

const eq = computeConoverSquaredRanks({ groups: [[1, 2, 3, 4], [11, 12, 13, 14]] });
assert.ok(eq.ok && eq.statT < 1e-6 && eq.homogeneous);
assert.ok(!parseConoverGroupsText("1 2 3").ok);
assert.ok(!parseConoverGroupsText("NaN 2 3\n4 5 6").ok);
console.log("1/1 conover-squared-ranks tests passed.");
