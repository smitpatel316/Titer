import assert from "node:assert/strict";
import { computeQuadeRankAncova, parseQuadeRowsText } from "../src/stats/grouped/quade-rank-ancova";
const r = computeQuadeRankAncova({ groups: ["A","A","A","A","B","B","B","B"], x: [1,2,3,4,1,2,3,4], y: [2.1,3.0,4.2,5.1,4.0,5.2,6.1,7.3] });
assert.ok(r.ok && r.df1 === 1 && r.df2 === 6 && r.fStatistic > 5 && r.pValue < 0.1);
const p = parseQuadeRowsText("group,x,y\nA,1,2.1\nA,2,3.0\nA,3,4.2\nA,4,5.1\nB,1,4.0\nB,2,5.2\nB,3,6.1\nB,4,7.3");
assert.ok(p.ok && p.groups.length === 8);
assert.ok(!computeQuadeRankAncova({ groups: ["A","A","B","B"], x: [1,2,3,4], y: [1,2,3,4] }).ok);
console.log("1/1 quade-rank-ancova tests passed.");
