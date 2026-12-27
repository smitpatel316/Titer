import assert from "node:assert/strict";
import {
  analyzeBayesAbBeta,
  parseStrictFinite,
} from "../src/stats/contingency/bayes-ab-beta-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("closed-form Beta(1,2) vs Beta(2,1) matches exact P(pB>pA)=5/6", () => {
  const res = analyzeBayesAbBeta({ kA: 0, nA: 1, kB: 1, nB: 1, alpha0: 1, beta0: 1 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.probBGtA - 5 / 6) < 1e-6);
});

check("symmetric arms yield P(B>A)=0.5, BF10<1, and exact expected-loss conservation", () => {
  const res = analyzeBayesAbBeta({ kA: 15, nA: 30, kB: 15, nB: 30 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.probBGtA - 0.5) < 1e-9);
  assert.ok(res.bf10 < 1);
  assert.ok(Math.abs(res.expectedLossB - res.expectedLossA - (res.meanA - res.meanB)) < 1e-9);

  const asym = analyzeBayesAbBeta({ kA: 10, nA: 30, kB: 20, nB: 30 });
  assert.ok(asym.ok);
  assert.ok(Math.abs(asym.expectedLossB - asym.expectedLossA - (asym.meanA - asym.meanB)) < 1e-9);
});

check("strong effect gives BF10>100, positive CrI, and rejects invalid inputs", () => {
  const strong = analyzeBayesAbBeta({ kA: 6, nA: 30, kB: 24, nB: 30 });
  assert.ok(strong.ok);
  assert.ok(strong.bf10 > 100);
  assert.ok(strong.diffCiLow > 0);
  assert.ok(strong.probBGtA > 0.999);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(analyzeBayesAbBeta({ kA: 31, nA: 30, kB: 10, nB: 30 }).ok, false);
  assert.equal(analyzeBayesAbBeta({ kA: 0, nA: 0, kB: 1, nB: 1 }).ok, false);
  assert.equal(analyzeBayesAbBeta({ kA: 5, nA: 10, kB: 5, nB: 10, alpha0: 0 }).ok, false);
});

console.log(`bayes-ab-beta-suite: ${passed} passed`);
