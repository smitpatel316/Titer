/// <reference types="node" />
import assert from "node:assert/strict";
import { computeSimonTwoStage } from "../src/stats/column/simon-two-stage-trial";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("classic Simon (1989) p0=0.20, p1=0.40, alpha=0.05, beta=0.20", () => {
  const res = computeSimonTwoStage({ p0: 0.2, p1: 0.4, alpha: 0.05, beta: 0.2, maxN: 60 });
  assert.ok(res.ok);
  // Classic published values: Optimal 3/13 -> 12/43 (EN0=24.7), Minimax 4/18 -> 11/39 (Wait: exact depends on strict alpha<=0.05, beta<=0.20)
  // Verify exact design invariants:
  assert.ok(res.optimal.alphaActual <= 0.05);
  assert.ok(res.optimal.powerActual >= 0.8);
  assert.ok(res.minimax.alphaActual <= 0.05);
  assert.ok(res.minimax.powerActual >= 0.8);
  assert.ok(res.optimal.en0 <= res.minimax.en0 + 1e-9);
  assert.ok(res.minimax.n <= res.optimal.n);
  // Known exact Simon (1989) optimal for (0.2, 0.4, 0.05, 0.2) is r1/n1=3/13, r/n=12/43
  assert.equal(res.optimal.r1, 3);
  assert.equal(res.optimal.n1, 13);
  assert.equal(res.optimal.r, 12);
  assert.equal(res.optimal.n, 43);
});

check("rejects invalid rates, error rates, and tight maxN", () => {
  assert.ok(!computeSimonTwoStage({ p0: 0.4, p1: 0.2 }).ok);
  assert.ok(!computeSimonTwoStage({ p0: 0, p1: 0.3 }).ok);
  assert.ok(!computeSimonTwoStage({ p0: 0.2, p1: 0.4, alpha: 0.6 }).ok);
  assert.ok(!computeSimonTwoStage({ p0: 0.2, p1: 0.25, maxN: 15 }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
