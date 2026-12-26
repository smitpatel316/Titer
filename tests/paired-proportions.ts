import assert from "node:assert/strict";
import { runCochransQ, runMcNemarTest } from "../src/stats/contingency/paired-proportions";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("McNemar exact, mid-p, Edwards, and risk difference match closed-form values", () => {
  const res = runMcNemarTest({ bothPos: 20, posToNeg: 15, negToPos: 3, bothNeg: 42 });
  assert.ok(!("error" in res));
  assert.equal(res.total, 80);
  assert.equal(res.discordant, 18);
  assert.ok(Math.abs(res.chi2Uncorrected - 8.0) < 1e-9);
  assert.ok(Math.abs(res.chi2Edwards - (11 * 11) / 18) < 1e-9);
  assert.ok(res.pExact < 0.01 && res.pMid < res.pExact);
  assert.ok(Math.abs((res.pairedOddsRatio ?? 0) - 5.0) < 1e-9);
  assert.ok(Math.abs(res.riskDiff - 12 / 80) < 1e-9);
  assert.equal(res.significantExact, true);

  const tie = runMcNemarTest({ bothPos: 10, posToNeg: 0, negToPos: 0, bothNeg: 10 });
  assert.ok(!("error" in tie));
  assert.equal(tie.pExact, 1);
  assert.equal(tie.pairedOddsRatio, null);
});

check("Cochran's Q detects repeated categorical differences and handles constant rows", () => {
  const mat: (0 | 1)[][] = [
    [1, 1, 0],
    [1, 0, 0],
    [1, 1, 0],
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 1],
    [1, 0, 0],
    [1, 1, 0],
  ];
  const res = runCochransQ(mat, ["A", "B", "C"]);
  assert.ok(!("error" in res));
  assert.equal(res.nSubjects, 8);
  assert.equal(res.df, 2);
  assert.ok(res.qStatistic > 6, `expected Q > 6, got ${res.qStatistic}`);
  assert.ok(res.pValue < 0.05);
  assert.equal(res.significant, true);

  const same = runCochransQ([
    [1, 1, 1],
    [0, 0, 0],
  ]);
  assert.ok(!("error" in same));
  assert.equal(same.qStatistic, 0);
  assert.equal(same.pValue, 1);
});

check("refuses invalid McNemar counts and malformed Cochran matrices", () => {
  assert.ok("error" in runMcNemarTest({ bothPos: -1, posToNeg: 2, negToPos: 1, bothNeg: 3 }));
  assert.ok("error" in runMcNemarTest({ bothPos: 1.5, posToNeg: 2, negToPos: 1, bothNeg: 3 }));
  assert.ok("error" in runCochransQ([[1, 0], [0, 1]])); // < 3 conditions
  assert.ok("error" in runCochransQ([[1, 0, 1], [1, 0]])); // ragged
});

console.log(`\n${passed}/3 checks passed.`);
