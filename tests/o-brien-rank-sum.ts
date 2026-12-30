import assert from "node:assert/strict";
import { computeObrienRankSum, parseObrienMatrixText } from "../src/stats/column/o-brien-rank-sum";

const p = parseObrienMatrixText("0 1 2\n0 2 1\n0 3 3\n0 2 2\n1 10 12\n1 11 10\n1 9 13\n1 12 11");
assert.ok(p.ok);
const r = computeObrienRankSum(p);
assert.ok(
  r.ok &&
    r.n0 === 4 &&
    r.n1 === 4 &&
    r.nEndpoints === 2 &&
    Math.abs(r.meanScore0 - 5) < 1e-9 &&
    Math.abs(r.meanScore1 - 13) < 1e-9 &&
    r.tStat > 6 &&
    r.pValue < 0.01,
);
assert.ok(!parseObrienMatrixText("0 1 2").ok);
assert.ok(!parseObrienMatrixText("0 1 2\n0 2 1\n0 3 3\n0 2 2\n1 10 12\n1 11 10\n1 9 13\n2 12 11").ok);
assert.ok(!parseObrienMatrixText("0 1 NaN\n0 2 1\n0 3 3\n0 2 2\n1 10 12\n1 11 10\n1 9 13\n1 12 11").ok);
assert.ok(!computeObrienRankSum({ rows: p.rows.slice(0, 7) }).ok);
console.log("1/1 o-brien-rank-sum tests passed.");
