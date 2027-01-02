import assert from "node:assert/strict";
import { computeGoodmanKruskalTau, parseGkTauMatrixText } from "../src/stats/column/goodman-kruskal-tau-nom";

// Perfect bijection => tau(Y|X) = tau(X|Y) = 1
const perf = computeGoodmanKruskalTau({ counts: [[20, 0], [0, 20]] });
assert.equal(perf.ok, true);
if (perf.ok) {
  assert.ok(Math.abs(perf.tauColGivenRow - 1) < 1e-12);
  assert.ok(Math.abs(perf.tauRowGivenCol - 1) < 1e-12);
  assert.equal(perf.tableData.columns.length, 3);
}

// Independence => tau = 0
const indep = computeGoodmanKruskalTau({ counts: [[10, 20], [15, 30]] });
assert.equal(indep.ok, true);
if (indep.ok) {
  assert.ok(Math.abs(indep.tauColGivenRow) < 1e-12);
  assert.ok(Math.abs(indep.tauRowGivenCol) < 1e-12);
}

// Asymmetric determinism: X determines Y => tau(Y|X)=1, tau(X|Y)<1
const asym = computeGoodmanKruskalTau({ counts: [[10, 0], [10, 0], [0, 20]] });
assert.equal(asym.ok, true);
if (asym.ok) {
  assert.ok(Math.abs(asym.tauColGivenRow - 1) < 1e-12);
  assert.ok(asym.tauRowGivenCol < 0.7);
}

assert.equal(computeGoodmanKruskalTau({ counts: [[0, 0], [10, 10]] }).ok, false);
assert.equal(parseGkTauMatrixText("10 20").ok, false);
console.log("ok   goodman-kruskal-tau-nom tests passed");
