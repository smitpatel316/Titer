import assert from "node:assert/strict";
import { computeDoornikHansenNormality, parseDoornikSeriesText } from "../src/stats/column/doornik-hansen-normality";

const p = parseDoornikSeriesText("1 1 1 1 2 2 3 10 25 50");
assert.ok(p.ok);
const r = computeDoornikHansenNormality(p);
assert.ok(r.ok && r.n === 10 && r.statisticE > 6 && r.pValue < 0.05 && Number.isFinite(r.z1) && Number.isFinite(r.z2));
assert.ok(!parseDoornikSeriesText("1 2 3 4 5 6 7").ok);
assert.ok(!parseDoornikSeriesText("1 2 3 NaN 5 6 7 8").ok);
assert.ok(!computeDoornikHansenNormality({ values: [5, 5, 5, 5, 5, 5, 5, 5] }).ok);
console.log("1/1 doornik-hansen-normality tests passed.");
