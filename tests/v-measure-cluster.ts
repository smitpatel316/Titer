import assert from "node:assert/strict";
import { computeVMeasure, parseVMeasureMatrixText } from "../src/stats/column/v-measure-cluster";

const perfect = computeVMeasure({ counts: [[30, 0], [0, 30]], beta: 1 });
assert.equal(perfect.ok, true);
if (perfect.ok) {
  assert.ok(Math.abs(perfect.homogeneity - 1) < 1e-12);
  assert.ok(Math.abs(perfect.completeness - 1) < 1e-12);
  assert.ok(Math.abs(perfect.vMeasure - 1) < 1e-12);
  assert.ok(Math.abs(perfect.nmiArithmetic - 1) < 1e-12);
  assert.equal(perfect.tableData.columns.length, 3);
}

// Beta weighting: pure split (homogeneity = 1, completeness < 1)
const split = computeVMeasure({ counts: [[10, 10, 0], [0, 0, 20]], beta: 2 });
assert.equal(split.ok, true);
if (split.ok) {
  assert.ok(Math.abs(split.homogeneity - 1) < 1e-12);
  assert.ok(split.completeness < 1 && split.completeness > 0.5);
  assert.ok(split.vMeasure < split.homogeneity && split.vMeasure > split.completeness);
}

assert.equal(computeVMeasure({ counts: [[10, 5], [5, 10]], beta: 0 }).ok, false);
assert.equal(parseVMeasureMatrixText("1, -1\n2, 3").ok, false);
console.log("ok   v-measure-cluster tests passed");
