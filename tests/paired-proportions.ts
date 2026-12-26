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


check("sweep178 A7/A13: OR 0/Infinity and Newcombe RD CI at boundaries", () => {
  const zero = runMcNemarTest({ bothPos: 10, posToNeg: 0, negToPos: 5, bothNeg: 10 });
  assert.ok(!("error" in zero));
  assert.equal(zero.pairedOddsRatio, 0);
  const inf = runMcNemarTest({ bothPos: 0, posToNeg: 5, negToPos: 0, bothNeg: 0 });
  assert.ok(!("error" in inf));
  assert.equal(inf.pairedOddsRatio, Infinity);
  // Hand-computed Newcombe CI for b=N=5,c=0: [0.386, 1] (Wald gave [1,1]).
  assert.ok(Math.abs(inf.riskDiffCiLow - 0.3855) < 0.001);
  assert.equal(inf.riskDiffCiHigh, 1);
  const single = runMcNemarTest({ bothPos: 0, posToNeg: 0, negToPos: 0, bothNeg: 1 });
  assert.ok(!("error" in single));
  // Hand-computed: +/- z^2/(1+z^2) = +/-0.7935 (Wald gave [0,0]).
  assert.ok(Math.abs(single.riskDiffCiLow + 0.7935) < 0.001);
  assert.ok(Math.abs(single.riskDiffCiHigh - 0.7935) < 0.001);
  const def = runMcNemarTest({ bothPos: 20, posToNeg: 15, negToPos: 3, bothNeg: 42 });
  assert.ok(!("error" in def));
  // Hand-computed Newcombe CI [0.0505, 0.2449]; exact/mid-p lane-verified.
  assert.ok(Math.abs(def.riskDiffCiLow - 0.0505) < 0.001);
  assert.ok(Math.abs(def.riskDiffCiHigh - 0.2449) < 0.001);
  assert.ok(Math.abs(def.pExact - 0.007538) < 0.00001);
  assert.ok(Math.abs(def.pMid - 0.004425) < 0.00001);
});

check("sweep178 A2: huge counts use asymptotic switch; unsafe integers refused", () => {
  const tie = runMcNemarTest({ bothPos: 0, posToNeg: 1e9, negToPos: 1e9, bothNeg: 0 });
  assert.ok(!("error" in tie));
  assert.equal(tie.pExact, 1);
  const huge = runMcNemarTest({ bothPos: 0, posToNeg: 100000, negToPos: 99000, bothNeg: 0 });
  assert.ok(!("error" in huge));
  assert.equal(huge.pExact, huge.pEdwards);
  assert.equal(huge.pMid, huge.pUncorrected);
  assert.ok(huge.pExact > 0.02 && huge.pExact < 0.03);
  assert.ok(
    "error" in
      runMcNemarTest({ bothPos: Number.MAX_SAFE_INTEGER + 1, posToNeg: 1, negToPos: 1, bothNeg: 1 }),
  );
});

console.log(`\n${passed}/5 checks passed.`);
