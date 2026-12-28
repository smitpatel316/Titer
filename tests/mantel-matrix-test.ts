import assert from "node:assert/strict";
import { runMantelTest } from "../src/stats/multiple/mantel-matrix-test";

let passed = 0;

// 1. Strongly correlated matrices yield rPearson > 0.9, rSpearman > 0.85, p < 0.02
const A = [
  [0, 1.0, 2.5, 4.0, 5.5],
  [1.0, 0, 1.8, 3.2, 4.8],
  [2.5, 1.8, 0, 1.6, 3.1],
  [4.0, 3.2, 1.6, 0, 1.7],
  [5.5, 4.8, 3.1, 1.7, 0],
];
const B = [
  [0, 1.2, 2.3, 4.1, 5.2],
  [1.2, 0, 1.6, 3.5, 4.5],
  [2.3, 1.6, 0, 1.9, 3.0],
  [4.1, 3.5, 1.9, 0, 1.4],
  [5.2, 4.5, 3.0, 1.4, 0],
];
const res = runMantelTest(A, B, 999, 42);
assert.equal(res.ok, true);
if (res.ok) {
  assert.ok(res.rPearson > 0.9);
  assert.ok(res.rSpearman > 0.85);
  assert.ok(res.pValue < 0.02);
}
passed++;

// 2. Identical matrices give exact rPearson = 1.0 and valid TableData
const self = runMantelTest(A, A, 499, 7);
assert.equal(self.ok, true);
if (self.ok) {
  assert.ok(Math.abs(self.rPearson - 1.0) < 1e-12);
  assert.deepEqual(self.tableData.columns, ["Metric", "Value", "Notes"]);
}
passed++;

// 3. Rejects <4 size, non-square, mismatched, non-symmetric, non-finite
const small = [[0, 1, 2], [1, 0, 1], [2, 1, 0]];
const asym = [[0, 1, 2, 3], [9, 0, 1, 2], [2, 1, 0, 1], [3, 2, 1, 0]];
assert.equal(runMantelTest(small, small).ok, false);
assert.equal(runMantelTest(A, [[0, 1], [1, 0]]).ok, false);
assert.equal(runMantelTest(asym, asym).ok, false);
assert.equal(runMantelTest([[0, 1, 2, NaN], [1, 0, 1, 2], [2, 1, 0, 1], [NaN, 2, 1, 0]], A.slice(0, 4).map(r => r.slice(0, 4))).ok, false);
passed++;

console.log(`mantel-matrix-test: ${passed}/3 checks passed`);
