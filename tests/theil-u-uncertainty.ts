import assert from "node:assert/strict";
import { computeTheilU, parseTheilUMatrixText } from "../src/stats/column/theil-u-uncertainty";

// Perfect 1-to-1 bijection => U(Y|X) = U(X|Y) = U_sym = 1
const perf = computeTheilU({ counts: [[25, 0], [0, 25]] });
assert.equal(perf.ok, true);
if (perf.ok) {
  assert.ok(Math.abs(perf.uColGivenRow - 1) < 1e-12);
  assert.ok(Math.abs(perf.uRowGivenCol - 1) < 1e-12);
  assert.ok(Math.abs(perf.uSymmetric - 1) < 1e-12);
  assert.equal(perf.tableData.columns.length, 3);
}

// Exact independence => I = 0, all U = 0
const indep = computeTheilU({ counts: [[10, 20], [15, 30]] });
assert.equal(indep.ok, true);
if (indep.ok) {
  assert.ok(Math.abs(indep.mutualInfoBits) < 1e-12);
  assert.ok(Math.abs(indep.uSymmetric) < 1e-12);
}

// Asymmetric determinism: X determines Y perfectly (U(Y|X)=1), Y does NOT determine X (U(X|Y)<1)
const asym = computeTheilU({ counts: [[10, 0], [10, 0], [0, 20]] });
assert.equal(asym.ok, true);
if (asym.ok) {
  assert.ok(Math.abs(asym.uColGivenRow - 1) < 1e-12);
  assert.ok(asym.uRowGivenCol < 0.7);
}

assert.equal(computeTheilU({ counts: [[0, 0], [10, 10]] }).ok, false);
assert.equal(parseTheilUMatrixText("10 20").ok, false);
console.log("ok   theil-u-uncertainty tests passed");
