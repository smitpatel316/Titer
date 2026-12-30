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
// Sweep195: scale invariance at extreme magnitudes.
import { computeDoornikHansenNormality as dh195 } from "../src/stats/column/doornik-hansen-normality";
const dhBase = [1, 1, 1, 1, 2, 2, 3, 10, 25, 50];
const dhRef = dh195({ values: dhBase });
for (const s of [1e200, 1e-200]) {
  const r195 = dh195({ values: dhBase.map((v) => v * s) });
  assert.ok(r195.ok && dhRef.ok && Math.abs(r195.statisticE - dhRef.statisticE) < 1e-6, `DH scale ${s}`);
}
