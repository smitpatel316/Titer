import assert from "node:assert/strict";
import { computeSavageExponentialScores, parseTwoSampleListsText } from "../src/stats/column/savage-exponential-scores";

const p = parseTwoSampleListsText("A: 1.2, 2.4, 3.1, 4.5, 5.2\nB: 4.8, 6.9, 8.3, 11.2, 15.7");
assert.ok(p.ok);
const r = computeSavageExponentialScores({ a: p.a, b: p.b });
assert.ok(r.ok && r.zStat < -1.5 && r.pValue < 0.1);
assert.ok(!parseTwoSampleListsText("A: NaN, 1, 2\nB: 3, 4, 5").ok);
console.log("1/1 savage-exponential-scores tests passed.");
