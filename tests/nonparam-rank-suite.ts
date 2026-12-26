import assert from "node:assert/strict";
import {
  runMannWhitneySuite,
  runWilcoxonSignedRank,
} from "../src/stats/column/nonparam-rank-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Mann-Whitney U detects separated groups with exact A12=1 and Hodges-Lehmann shift", () => {
  const res = runMannWhitneySuite([10, 12, 11, 13, 12, 14], [2, 3, 4, 2, 5, 3]);
  assert.ok(!("error" in res));
  assert.equal(res.uStat, 0);
  assert.equal(res.a12, 1);
  assert.equal(res.rankBiserial, 1);
  assert.ok(res.pValue < 0.01);
  assert.ok(res.hlShift >= 8 && res.hlShift <= 10);
  assert.equal(res.significant, true);

  const tied = runMannWhitneySuite([5, 5, 5], [5, 5, 5]);
  assert.ok(!("error" in tied));
  assert.equal(tied.pValue, 1);
});

check("Wilcoxon signed-rank computes exact W, pseudomedian, and handles all-zero diffs", () => {
  const wx = runWilcoxonSignedRank([10, 12, 14, 16, 18, 20], [15, 17, 19, 21, 23, 25]);
  assert.ok(!("error" in wx));
  assert.equal(wx.wStat, 0);
  assert.equal(wx.rankBiserial, 1);
  assert.ok(Math.abs(wx.pseudomedian - 5) < 1e-9);
  assert.ok(wx.pValue < 0.05);

  const zeros = runWilcoxonSignedRank([1, 2, 3], [1, 2, 3]);
  assert.ok(!("error" in zeros));
  assert.equal(zeros.pValue, 1);
  assert.equal(zeros.pseudomedian, 0);
});

check("refuses insufficient observations and mismatched paired lengths loudly", () => {
  assert.ok("error" in runMannWhitneySuite([1], [2, 3]));
  assert.ok("error" in runWilcoxonSignedRank([1, 2, 3], [1, 2]));
});

console.log(`\n${passed}/3 checks passed.`);
