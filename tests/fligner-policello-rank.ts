import assert from "node:assert/strict";
import { computeFlignerPolicelloRank, parseFpGroupsText } from "../src/stats/column/fligner-policello-rank";

const p = parseFpGroupsText("1 2 3 4 6 7\n5 8 9 10 11 12");
assert.ok(p.ok);
const r = computeFlignerPolicelloRank(p);
assert.ok(r.ok && r.uFp < -3 && r.pValue < 0.01 && r.stochasticSuperiority > 0 && r.stochasticSuperiority < 0.2);

const sep = parseFpGroupsText("1 2 3 4 5\n10 11 12 13 14");
assert.ok(sep.ok);
assert.ok(!computeFlignerPolicelloRank(sep).ok);

assert.ok(!parseFpGroupsText("1 2 3\n4 5 6").ok);
assert.ok(!parseFpGroupsText("NaN 2 3 4\n5 6 7 8").ok);
console.log("1/1 fligner-policello-rank tests passed.");
