import assert from "node:assert/strict";
import { computeZeroInflatedNb, lgamma, parseCountsText } from "../src/stats/multiple/zero-inflated-nb";
let passed = 0;
assert.ok(Math.abs(lgamma(5) - Math.log(24)) < 1e-10);
assert.ok(Math.abs(lgamma(1)) < 1e-12);
passed++;
const counts = [0,0,0,0,0,0,0,0,0,0,1,2,1,3,5,2,8,1,4,12,3,2,6,1,9,2,0,0,4,7];
const r = computeZeroInflatedNb(counts);
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(r.pi > 0.05 && r.pi < 0.8, `pi ${r.pi}`);
  assert.ok(r.mu > r.overallMean);
  assert.ok(r.sizeK > 0);
  assert.ok(r.aicZinb < r.aicPoisson, `${r.aicZinb} vs ${r.aicPoisson}`);
  assert.ok(Math.abs(r.expectedZeros - r.zeros) < 3);
}
passed++;
assert.equal(computeZeroInflatedNb([0, 1, 2]).ok, false);
assert.equal(computeZeroInflatedNb(new Array(12).fill(0)).ok, false);
assert.equal(computeZeroInflatedNb([0,1,2,3,4,5,6,7,8,9,-1,2]).ok, false);
assert.equal(parseCountsText("1, x").ok, false);
passed++;
console.log(`zero-inflated-nb: ${passed}/3 checks passed`);
