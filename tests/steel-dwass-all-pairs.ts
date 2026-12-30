import assert from "node:assert/strict";
import { computeSteelDwassAllPairs, parseSteelDwassGroupsText } from "../src/stats/grouped/steel-dwass-all-pairs";

const p = parseSteelDwassGroupsText("1 2 3 4 5\n6 7 8 9 10\n20 21 22 23 24");
assert.ok(p.ok && p.groups.length === 3);
const r = computeSteelDwassAllPairs(p);
assert.ok(r.ok && r.nComparisons === 3 && r.pairs.every((pair) => pair.pAdj < 0.05));
assert.ok(!parseSteelDwassGroupsText("1 2 3\n4 5 6").ok);
assert.ok(!parseSteelDwassGroupsText("NaN 2 3\n4 5 6\n7 8 9").ok);
assert.ok(!computeSteelDwassAllPairs({ groups: [[5, 5, 5], [5, 5, 5], [1, 2, 3]] }).ok);
console.log("1/1 steel-dwass-all-pairs tests passed.");
