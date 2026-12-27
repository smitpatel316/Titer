import assert from "node:assert/strict";
import { fitFirthLogistic } from "../src/stats/xy/firth-logistic-suite";

let passed = 0;

// 1. Finite stabilized MLE on completely separated binary data
const sepX = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5];
const sepY = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
const sep = fitFirthLogistic(sepX, sepY);
assert.equal(sep.ok, true);
if (sep.ok) {
  assert.equal(sep.completeSeparation, true);
  assert.ok(Number.isFinite(sep.b1) && sep.b1 > 0 && sep.b1 < 10);
  assert.ok(Number.isFinite(sep.seB1) && sep.seB1 > 0 && sep.seB1 < 10);
  assert.ok(sep.oddsRatio > 1);
}
passed++;

// 2. Overlapping binary data gives p < 0.05 and valid TableData
const ovX = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5];
const ovY = [0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1];
const ov = fitFirthLogistic(ovX, ovY);
assert.equal(ov.ok, true);
if (ov.ok) {
  assert.equal(ov.completeSeparation, false);
  assert.ok(ov.pValue < 0.05 && ov.b1 > 0);
  assert.deepEqual(ov.tableData.columns, ["Parameter", "Firth Estimate", "Details"]);
}
passed++;

// 3. Rejects non-binary y, single class, <6 rows, zero-variance x, non-finite
assert.equal(fitFirthLogistic([1, 2, 3, 4, 5, 6], [0, 0.5, 0, 1, 1, 1]).ok, false);
assert.equal(fitFirthLogistic([1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 1]).ok, false);
assert.equal(fitFirthLogistic([1, 2, 3, 4, 5], [0, 0, 1, 1, 1]).ok, false);
assert.equal(fitFirthLogistic([2, 2, 2, 2, 2, 2], [0, 0, 0, 1, 1, 1]).ok, false);
assert.equal(fitFirthLogistic([1, 2, NaN, 4, 5, 6], [0, 0, 0, 1, 1, 1]).ok, false);
passed++;

console.log(`firth-logistic-suite: ${passed}/3 checks passed`);
