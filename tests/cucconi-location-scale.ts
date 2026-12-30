import assert from "node:assert/strict";
import { computeCucconiLocationScale, parseCucconiGroupsText } from "../src/stats/column/cucconi-location-scale";

const p = parseCucconiGroupsText("1 2 3 4 5 6\n10 11 12 13 14 15");
assert.ok(p.ok);
const r = computeCucconiLocationScale(p);
assert.ok(r.ok && r.cucconiC > 3 && r.pValue < 0.05);

const same = computeCucconiLocationScale({ x: [1, 3, 5, 7], y: [2, 4, 6, 8] });
assert.ok(same.ok && same.pValue > 0.5);
assert.ok(!parseCucconiGroupsText("1 2 3").ok);
assert.ok(!parseCucconiGroupsText("NaN 2 3\n4 5 6").ok);
assert.ok(!computeCucconiLocationScale({ x: [5, 5, 5], y: [5, 5, 5] }).ok);
console.log("1/1 cucconi-location-scale tests passed.");
