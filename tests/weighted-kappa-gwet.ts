import assert from "node:assert/strict";
import { computeWeightedKappaGwet, parseTableText } from "../src/stats/multiple/weighted-kappa-gwet";
let passed = 0;
const sym = computeWeightedKappaGwet([[45, 5], [5, 45]]);
assert.equal(sym.ok, true);
if (sym.ok) {
  assert.ok(Math.abs(sym.kappa - 0.8) < 1e-12);
  assert.ok(Math.abs(sym.gwetAc1 - 0.8) < 1e-12);
  assert.ok(Math.abs(sym.observedAgreement - 0.9) < 1e-12);
}
passed++;
const perfect = computeWeightedKappaGwet([[30, 0, 0], [0, 20, 0], [0, 0, 10]]);
assert.equal(perfect.ok, true);
if (perfect.ok) { assert.ok(Math.abs(perfect.kappa - 1) < 1e-12); assert.ok(Math.abs(perfect.weightedKappaQuadratic - 1) < 1e-12); assert.ok(Math.abs(perfect.gwetAc1 - 1) < 1e-12); }
passed++;
// Prevalence paradox: high agreement, skewed marginals -> AC1 > kappa.
const skewed = computeWeightedKappaGwet([[90, 5], [4, 1]]);
assert.equal(skewed.ok, true);
if (skewed.ok) assert.ok(skewed.gwetAc1 > skewed.kappa);
passed++;
assert.equal(computeWeightedKappaGwet([[10, 0], [0, 0]]).ok, false); // pe = 1
assert.equal(computeWeightedKappaGwet([[1, -1], [0, 1]]).ok, false);
assert.equal(computeWeightedKappaGwet([[1, 2, 3], [4, 5, 6]]).ok, false); // not square
assert.equal(parseTableText("1, x\n2, 3").ok, false);
passed++;
console.log(`weighted-kappa-gwet: ${passed}/4 checks passed`);
