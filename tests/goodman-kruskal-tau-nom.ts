import assert from "node:assert/strict";
import { computeGoodmanKruskalTau, parseGkTauMatrixText } from "../src/stats/column/goodman-kruskal-tau-nom";

// Perfect bijection => tau(Y|X) = tau(X|Y) = 1
const perf = computeGoodmanKruskalTau({ counts: [[20, 0], [0, 20]] });
assert.equal(perf.ok, true);
if (perf.ok) {
  assert.ok(Math.abs((perf.tauColGivenRow as number) - 1) < 1e-12);
  assert.ok(Math.abs((perf.tauRowGivenCol as number) - 1) < 1e-12);
  assert.equal(perf.tableData.columns.length, 3);
}

// Independence => tau = 0
const indep = computeGoodmanKruskalTau({ counts: [[10, 20], [15, 30]] });
assert.equal(indep.ok, true);
if (indep.ok) {
  assert.ok(Math.abs(indep.tauColGivenRow as number) < 1e-12);
  assert.ok(Math.abs(indep.tauRowGivenCol as number) < 1e-12);
}

// Asymmetric determinism: X determines Y => tau(Y|X)=1, tau(X|Y)<1
const asym = computeGoodmanKruskalTau({ counts: [[10, 0], [10, 0], [0, 20]] });
assert.equal(asym.ok, true);
if (asym.ok) {
  assert.ok(Math.abs((asym.tauColGivenRow as number) - 1) < 1e-12);
  assert.ok((asym.tauRowGivenCol as number) < 0.7);
}

// Sweep210: degenerate row marginal nulls only tau(row|col).
const degen = computeGoodmanKruskalTau({ counts: [[0, 0], [10, 10]] });
assert.equal(degen.ok, true);
if (degen.ok) { assert.equal(degen.tauColGivenRow, 0); assert.equal(degen.tauRowGivenCol, null); }
assert.equal(parseGkTauMatrixText("10 20").ok, false);
console.log("ok   goodman-kruskal-tau-nom tests passed");
