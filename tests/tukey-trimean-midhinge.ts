import assert from "node:assert/strict";
import { computeTukeyTrimeanMidhinge, parseTukeySeriesText } from "../src/stats/column/tukey-trimean-midhinge";

const p = parseTukeySeriesText("10 12 14 16 18 20 22 24 100");
assert.ok(p.ok);
const r = computeTukeyTrimeanMidhinge(p);
assert.ok(
  r.ok &&
    r.q1 === 14 &&
    r.median === 18 &&
    r.q3 === 22 &&
    r.iqr === 8 &&
    r.midhinge === 18 &&
    r.trimean === 18 &&
    r.outerOutliers === 1 &&
    r.innerOutliers === 0,
);
assert.ok(!parseTukeySeriesText("1 2 3").ok);
assert.ok(!parseTukeySeriesText("1 2 NaN 4").ok);
console.log("1/1 tukey-trimean-midhinge tests passed.");
