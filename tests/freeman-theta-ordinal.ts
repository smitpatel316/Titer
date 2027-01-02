import assert from "node:assert/strict";
import { computeFreemanTheta, parseFreemanMatrixText } from "../src/stats/column/freeman-theta-ordinal";

// Complete stochastic separation => theta = 1
const sep = computeFreemanTheta({ counts: [[10, 0, 0], [0, 10, 0], [0, 0, 10]] });
assert.equal(sep.ok, true);
if (sep.ok) {
  assert.ok(Math.abs(sep.freemanTheta - 1) < 1e-12);
  assert.equal(sep.tableData.columns.length, 3);
}

// Identical ordinal distributions across nominal groups => theta = 0
const zero = computeFreemanTheta({ counts: [[5, 10, 5], [10, 20, 10]] });
assert.equal(zero.ok, true);
if (zero.ok) assert.ok(Math.abs(zero.freemanTheta) < 1e-12);

// Row permutation & column reversal invariance
const a = computeFreemanTheta({ counts: [[18, 8, 2], [6, 14, 10], [2, 7, 21]] });
const b = computeFreemanTheta({ counts: [[21, 7, 2], [2, 8, 18], [10, 14, 6]] });
assert.equal(a.ok, true);
assert.equal(b.ok, true);
if (a.ok && b.ok) assert.ok(Math.abs(a.freemanTheta - b.freemanTheta) < 1e-12);

assert.equal(computeFreemanTheta({ counts: [[0, 0], [5, 5]] }).ok, false);
assert.equal(parseFreemanMatrixText("5 5").ok, false);
console.log("ok   freeman-theta-ordinal tests passed");
