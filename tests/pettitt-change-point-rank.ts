import assert from "node:assert/strict";
import { computePettittChangePointRank, parsePettittSeriesText } from "../src/stats/column/pettitt-change-point-rank";

const p = parsePettittSeriesText("1 2 1 2 1 2 10 11 10 11 10 11");
assert.ok(p.ok);
const r = computePettittChangePointRank(p);
assert.ok(r.ok && r.tStar === 6 && r.kT === 36 && r.pValue < 0.05);
assert.ok(!parsePettittSeriesText("1 2 3 4 5").ok);
assert.ok(!parsePettittSeriesText("NaN 2 3 4 5 6").ok);
assert.ok(!computePettittChangePointRank({ values: [3, 3, 3, 3, 3, 3] }).ok);
console.log("1/1 pettitt-change-point-rank tests passed.");
