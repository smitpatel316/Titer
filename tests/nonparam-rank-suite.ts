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


// Sweep 178 D2 pins (hand-computed exact p-values).
check("D2: exact small-n p-values (Wilcoxon 0.0625, Mann-Whitney 1/3)", () => {
  const wx = runWilcoxonSignedRank([0, 0, 0, 0, 0], [5, 5, 5, 5, 5]);
  assert.ok(!("error" in wx));
  assert.equal(wx.pValueMethod, "exact");
  assert.ok(Math.abs(wx.pValue - 0.0625) < 1e-12); // 2/32, not asymptotic 0.0369
  assert.equal(wx.significant, false);

  const mw = runMannWhitneySuite([3, 4], [1, 2]);
  assert.ok(!("error" in mw));
  assert.equal(mw.pValueMethod, "exact");
  assert.ok(Math.abs(mw.pValue - 1 / 3) < 1e-12); // 2/6, not asymptotic 0.245

  const mwBig = runMannWhitneySuite(
    Array.from({ length: 11 }, (_, i) => i + 12),
    Array.from({ length: 11 }, (_, i) => i + 1),
  );
  assert.ok(!("error" in mwBig));
  assert.equal(mwBig.pValueMethod, "asymptotic");
  assert.ok(mwBig.pValue < 0.001);

  const wxBig = runWilcoxonSignedRank(
    Array.from({ length: 21 }, () => 0),
    Array.from({ length: 21 }, (_, i) => i + 1),
  );
  assert.ok(!("error" in wxBig));
  assert.equal(wxBig.pValueMethod, "asymptotic");
});

check("D5: huge rank arrays are capped with a loud error", () => {
  assert.ok("error" in runMannWhitneySuite(
    Array.from({ length: 1001 }, () => 1),
    Array.from({ length: 1000 }, () => 2),
  ));
  assert.ok("error" in runWilcoxonSignedRank(
    Array.from({ length: 1401 }, () => 0),
    Array.from({ length: 1401 }, () => 1),
  ));
});

check("D6: overflow differences error; huge Walsh averages stay finite", () => {
  assert.ok("error" in runMannWhitneySuite([1e308, 1e308], [-1e308, -1e308]));
  assert.ok("error" in runWilcoxonSignedRank([-1e308, -1e308], [1e308, 1e308]));
  const wx = runWilcoxonSignedRank([0, 0], [1e308, 1e308]);
  assert.ok(!("error" in wx));
  assert.equal(wx.pseudomedian, 1e308);
  assert.ok(Math.abs(wx.pValue - 0.5) < 1e-12);
});

console.log(`\n${passed}/6 checks passed.`);
