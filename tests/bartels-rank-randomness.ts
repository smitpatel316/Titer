import assert from "node:assert/strict";
import { computeBartelsRankRandomness, parseSeriesText } from "../src/stats/column/bartels-rank-randomness";

const p = parseSeriesText("1 2 3 4 5 6 7 8 9 10");
assert.ok(p.ok);
const r = computeBartelsRankRandomness(p);
assert.ok(r.ok && r.rvn < 0.5 && r.zStat < -2 && r.pValue < 0.01);

const osc = computeBartelsRankRandomness({ values: [1, 10, 2, 9, 3, 8, 4, 7] });
assert.ok(osc.ok && osc.rvn > 2.5);
assert.ok(!parseSeriesText("1 2 3 4").ok);
assert.ok(!parseSeriesText("NaN 2 3 4 5").ok);
assert.ok(!computeBartelsRankRandomness({ values: [5, 5, 5, 5, 5] }).ok);
console.log("1/1 bartels-rank-randomness tests passed.");
