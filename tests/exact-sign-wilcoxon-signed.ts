/// <reference types="node" />
import assert from "node:assert/strict";
import { computeExactPairedNonparam, parsePairedValuesText } from "../src/stats/column/exact-sign-wilcoxon-signed";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Exact DP Wilcoxon signed-rank & Binomial sign test for untied pairs (n=8)", () => {
  // Differences: 1,2,3,4,5,6,7,8 (all positive, untied) -> W- = 0, exact two-sided p = 2/256 = 0.0078125
  const r = computeExactPairedNonparam({
    pairs: [1, 2, 3, 4, 5, 6, 7, 8].map((d) => ({ pre: 10, post: 10 + d })),
  });
  assert.ok(r.ok);
  assert.equal(r.method, "exact-dp");
  assert.equal(r.wStat, 0);
  assert.ok(Math.abs(r.wilcoxonPValue - 2 / 256) < 1e-12);
  assert.ok(Math.abs(r.signPValue - 2 / 256) < 1e-12);
  assert.ok(Math.abs(r.pseudomedian - 4.5) < 1e-12);
  assert.ok(r.ciLo < r.pseudomedian && r.pseudomedian < r.ciHi);
});

check("Rejects all-zero differences and handles ties via normal approx", () => {
  assert.equal(computeExactPairedNonparam({ pairs: [{ pre: 5, post: 5 }, { pre: 6, post: 6 }, { pre: 7, post: 7 }] }).ok, false);
  const p = parsePairedValuesText("pre,post\n10,12\n10,12\n10,14\n10,15");
  assert.ok(p.ok);
  const tied = computeExactPairedNonparam({ pairs: p.pairs });
  assert.ok(tied.ok && tied.hasTies && tied.method === "normal-approx");
});

console.log(`\n${passed}/${passed} checks passed.`);
