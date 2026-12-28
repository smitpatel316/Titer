/// <reference types="node" />
import assert from "node:assert/strict";
import { computeZeroTruncatedPoisson, parsePositiveCountsText } from "../src/stats/column/zero-truncated-poisson";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Zero-truncated Poisson MLE satisfies lambda/(1-exp(-lambda)) == mean and Chao1/Zelterman >= n", () => {
  const p = parsePositiveCountsText("1, 1, 1, 2, 2, 3, 1, 2, 4, 1, 2, 3");
  assert.ok(p.ok);
  const r = computeZeroTruncatedPoisson({ counts: p.counts });
  assert.ok(r.ok);
  const checkMean = r.lambdaMle / (1 - Math.exp(-r.lambdaMle));
  assert.ok(Math.abs(checkMean - r.sampleMean) < 1e-8);
  assert.ok(r.nTotalHt > r.nObserved && r.chao1Total >= r.nObserved && (r.zeltermanTotal === null || r.zeltermanTotal >= r.nObserved));
  assert.equal(parsePositiveCountsText("0, 1, 2").ok, false);
  assert.equal(computeZeroTruncatedPoisson({ counts: [1, 1, 1, 1] }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
