import assert from "node:assert/strict";
import { analyzeMarkovChain } from "../src/stats/multiple/markov-chain-suite";

let passed = 0;

// 1. Exact analytical 2-state stationary distribution & MFPT
const a = 0.2;
const b = 0.5;
const mc2 = analyzeMarkovChain(
  [
    [1 - a, a],
    [b, 1 - b],
  ],
  20,
);
assert.equal(mc2.ok, true);
if (mc2.ok) {
  assert.ok(Math.abs(mc2.stationary[0] - b / (a + b)) < 1e-12);
  assert.ok(Math.abs(mc2.stationary[1] - a / (a + b)) < 1e-12);
  assert.ok(Math.abs(mc2.mfpt[0][1] - 1 / a) < 1e-12);
  assert.ok(Math.abs(mc2.mfpt[1][0] - 1 / b) < 1e-12);
  assert.ok(Math.abs(mc2.mfpt[0][0] - (a + b) / b) < 1e-12);
}
passed++;

// 2. 3-state ergodic chain residual < 1e-10, P^n approaches pi, valid TableData
const mc3 = analyzeMarkovChain(
  [
    [0.7, 0.2, 0.1],
    [0.3, 0.4, 0.3],
    [0.2, 0.3, 0.5],
  ],
  30,
);
assert.equal(mc3.ok, true);
if (mc3.ok) {
  assert.ok(mc3.maxResidual < 1e-10);
  for (let i = 0; i < 3; i++) {
    const rsum = mc3.pN[i].reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(rsum - 1) < 1e-12);
    for (let j = 0; j < 3; j++) {
      assert.ok(Math.abs(mc3.pN[i][j] - mc3.stationary[j]) < 1e-5);
    }
  }
  assert.deepEqual(mc3.tableData.columns, ["State", "Stationary π", "Mean Return M_ii"]);
}
passed++;

// 3. Rejects non-square, negative, bad row sum, reducible/absorbing chain, bad steps
assert.equal(analyzeMarkovChain([[0.5, 0.5], [1]], 5).ok, false);
assert.equal(analyzeMarkovChain([[1.2, -0.2], [0.5, 0.5]], 5).ok, false);
assert.equal(analyzeMarkovChain([[0.5, 0.2], [0.5, 0.5]], 5).ok, false);
assert.equal(analyzeMarkovChain([[1, 0], [0, 1]], 5).ok, false);
assert.equal(analyzeMarkovChain([[0.5, 0.5], [0.5, 0.5]], 0).ok, false);
passed++;

console.log(`markov-chain-suite: ${passed}/3 checks passed`);
