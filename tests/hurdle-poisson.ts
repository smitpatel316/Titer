import assert from "node:assert/strict";
import { computeHurdlePoisson, parseCountsText } from "../src/stats/multiple/hurdle-poisson";
let passed = 0;
const r = computeHurdlePoisson([0, 0, 0, 0, 0, 0, 1, 2, 1, 3, 2, 4, 1, 2, 5, 3, 2, 1, 6, 3]);
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.pi0 - 0.3) < 1e-12);
  // Truncated mean identity: lambda/(1-exp(-lambda)) = positive mean.
  assert.ok(Math.abs(r.lambdaTruncated / (1 - Math.exp(-r.lambdaTruncated)) - r.positiveMean) < 1e-9);
  assert.ok(r.aicHurdle < r.aicPoisson);
  assert.ok(r.expectedZerosPoisson < r.zeros);
}
passed++;
const noZeros = computeHurdlePoisson([1, 2, 3, 2, 4, 3, 2, 5, 1, 3]);
assert.equal(noZeros.ok, true);
if (noZeros.ok) assert.equal(noZeros.pi0, 0);
passed++;
assert.equal(computeHurdlePoisson([0, 0, 0, 0, 0]).ok, false);
assert.equal(computeHurdlePoisson([0, 1, 1, 1, 1, 1]).ok, false); // boundary
assert.equal(computeHurdlePoisson([1, 2, -1, 3, 4]).ok, false);
assert.equal(computeHurdlePoisson([1, 2, 2.5, 3, 4]).ok, false);
assert.equal(parseCountsText("1, x").ok, false);
passed++;

// CodeRabbit #817: large counts must not do count-proportional work.
const big = computeHurdlePoisson([0, 0, 0, 100000, 200000, 150000, 120000, 180000]);
assert.equal(big.ok, true);
if (big.ok) assert.ok(Number.isFinite(big.aicHurdle) && Number.isFinite(big.aicPoisson));
passed++;
console.log(`hurdle-poisson: ${passed}/4 checks passed`);
