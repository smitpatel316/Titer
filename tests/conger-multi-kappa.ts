import assert from "node:assert/strict";
import { computeCongerMultiKappa, parseCongerMatrixText } from "../src/stats/column/conger-multi-kappa";

// For R=2 raters, Conger kappa == exact Cohen kappa:
// (A,A)x4, (A,B)x1, (B,A)x2, (B,B)x3 -> N=10, Po=0.7
// R1: pA=0.5, pB=0.5; R2: pA=0.6, pB=0.4 -> Pe_Cohen = 0.5*0.6 + 0.5*0.4 = 0.5 -> k_C = 0.4
const r2 = computeCongerMultiKappa({
  ratings: [
    ["A", "A"], ["A", "A"], ["A", "A"], ["A", "A"],
    ["A", "B"], ["B", "A"], ["B", "A"],
    ["B", "B"], ["B", "B"], ["B", "B"],
  ],
});
assert.equal(r2.ok, true);
if (r2.ok) {
  assert.ok(Math.abs(r2.po - 0.7) < 1e-12);
  assert.ok(Math.abs(r2.peConger - 0.5) < 1e-12);
  assert.ok(Math.abs(r2.kappaConger - 0.4) < 1e-12);
  assert.ok(r2.kappaConger >= r2.kappaFleiss);
  assert.equal(r2.tableData.columns.length, 3);
}

// 3 raters with distinct marginals => peConger < peFleiss => kappaConger > kappaFleiss
const r3 = computeCongerMultiKappa({
  ratings: [
    ["1", "1", "2"],
    ["1", "2", "2"],
    ["2", "2", "2"],
    ["1", "1", "1"],
    ["2", "1", "2"],
  ],
});
assert.equal(r3.ok, true);
if (r3.ok) {
  assert.ok(r3.peConger < r3.peFleiss);
  assert.ok(r3.kappaConger > r3.kappaFleiss);
}

// Reject single constant category & jagged rows
assert.equal(computeCongerMultiKappa({ ratings: [["A", "A"], ["A", "A"]] }).ok, false);
assert.equal(parseCongerMatrixText("A A\nA B C").ok, false);
assert.equal(parseCongerMatrixText("A A").ok, false);
console.log("ok   conger-multi-kappa tests passed");
