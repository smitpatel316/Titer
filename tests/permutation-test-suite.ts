import assert from "node:assert/strict";
import {
  analyzePermutationTest,
  parseStrictNumberList,
} from "../src/stats/column/permutation-test-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("two-sample exact enumerates C(8,4)=70 combinations for mean and median", () => {
  const meanRes = analyzePermutationTest({
    mode: "two-sample",
    statistic: "mean",
    groupA: [1, 2, 3, 4],
    groupB: [10, 11, 12, 13],
  });
  assert.ok(meanRes.ok);
  assert.equal(meanRes.method, "exact");
  assert.equal(meanRes.iterations, 70);
  assert.equal(meanRes.mcSe, 0);
  assert.ok(Math.abs(meanRes.observedDiff - -9) < 1e-12);
  assert.ok(Math.abs(meanRes.pValue - 2 / 70) < 1e-12);

  const medRes = analyzePermutationTest({
    mode: "two-sample",
    statistic: "median",
    groupA: [1, 2, 3, 4],
    groupB: [10, 11, 12, 13],
  });
  assert.ok(medRes.ok);
  assert.equal(medRes.method, "exact");
  // Exact median ties: [1,2,3,4]/[10,11,12,13], [1,2,3,10]/[4,11,12,13], and their swaps => 4/70
  assert.ok(Math.abs(medRes.pValue - 4 / 70) < 1e-12);

  const eqRes = analyzePermutationTest({
    mode: "two-sample",
    groupA: [5, 5, 5],
    groupB: [5, 5, 5],
  });
  assert.ok(eqRes.ok);
  assert.equal(eqRes.observedDiff, 0);
  assert.equal(eqRes.pValue, 1);
});

check("paired exact enumerates 2^6=64 sign flips", () => {
  const res = analyzePermutationTest({
    mode: "paired",
    groupA: [11, 13, 15, 17, 19, 21],
    groupB: [10, 11, 12, 13, 14, 15],
  });
  assert.ok(res.ok);
  assert.equal(res.method, "exact");
  assert.equal(res.iterations, 64);
  assert.ok(Math.abs(res.observedDiff - 3.5) < 1e-12);
  assert.ok(Math.abs(res.pValue - 2 / 64) < 1e-12);
});

check("Monte Carlo fallback is deterministic and rejects invalid inputs", () => {
  const groupA = Array.from({ length: 10 }, (_, i) => 10 + i);
  const groupB = Array.from({ length: 10 }, (_, i) => i);
  const r1 = analyzePermutationTest({ mode: "two-sample", groupA, groupB, nPerm: 2000, seed: 7 });
  const r2 = analyzePermutationTest({ mode: "two-sample", groupA, groupB, nPerm: 2000, seed: 7 });
  assert.ok(r1.ok && r2.ok);
  assert.equal(r1.method, "monte-carlo");
  assert.equal(r1.iterations, 2000);
  assert.ok(r1.pValue < 0.002);
  assert.equal(r1.pValue, r2.pValue);
  assert.equal(r1.nullQ025, r2.nullQ025);

  assert.equal(parseStrictNumberList("").ok, false);
  assert.equal(parseStrictNumberList("1, abc, 3").ok, false);
  assert.equal(analyzePermutationTest({ mode: "paired", groupA: [1, 2, 3], groupB: [1, 2] }).ok, false);
  assert.equal(analyzePermutationTest({ mode: "two-sample", groupA: [1], groupB: [2, 3] }).ok, false);
  assert.equal(analyzePermutationTest({ mode: "two-sample", groupA, groupB, nPerm: 50 }).ok, false);
});

console.log(`permutation-test-suite: ${passed} passed`);
