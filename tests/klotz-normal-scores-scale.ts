import assert from "node:assert/strict";
import { computeKlotzNormalScoresScale, parseKlotzTwoSampleText } from "../src/stats/column/klotz-normal-scores-scale";

const p = parseKlotzTwoSampleText("9.8 10.0 10.1 9.9 10.2 10.0\n2.0 18.0 4.0 16.0 1.0 19.0");
assert.ok(p.ok);
const r = computeKlotzNormalScoresScale(p);
assert.ok(
  r.ok &&
    r.m === 6 &&
    r.n === 6 &&
    r.kStat < r.expectedK &&
    r.zScore < -2 &&
    r.pValue < 0.05 &&
    r.varRatio !== null &&
    r.varRatio < 0.01,
);
assert.ok(!parseKlotzTwoSampleText("1 2 3 4").ok);
assert.ok(!parseKlotzTwoSampleText("1 2 3\n4 5 6 7").ok);
assert.ok(!parseKlotzTwoSampleText("1 2 NaN 4\n5 6 7 8").ok);
assert.ok(!computeKlotzNormalScoresScale({ groupX: [5, 5, 5, 5], groupY: [5, 5, 5, 5] }).ok);
console.log("1/1 klotz-normal-scores-scale tests passed.");
