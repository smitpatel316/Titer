import assert from "node:assert/strict";
import { fitParametricSurvival } from "../src/stats/survival/parametric-survival";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exponential MLE matches exact d / sum(t) and median ln(2)/rate", () => {
  const obs = [
    { time: 2, event: 1 as const },
    { time: 5, event: 1 as const },
    { time: 8, event: 0 as const },
    { time: 10, event: 1 as const },
    { time: 15, event: 1 as const },
  ];
  const res = fitParametricSurvival(obs);
  assert.ok(!("error" in res));
  const expectedRate = 4 / 40;
  assert.ok(Math.abs(res.expRate - expectedRate) < 1e-12);
  assert.ok(Math.abs(res.expMedian - Math.LN2 / expectedRate) < 1e-12);
  assert.ok(res.llWeibull >= res.llExp - 1e-9);
});

check("Weibull MLE recovers shape ≈ 2.0 and scale ≈ 10.0 on Weibull quantile grid", () => {
  const n = 20;
  const obs = Array.from({ length: n }, (_, i) => {
    const p = (i + 0.5) / n;
    const t = 10 * Math.pow(-Math.log(1 - p), 0.5);
    return { time: t, event: 1 as const };
  });
  const res = fitParametricSurvival(obs);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.weibullShape - 2.0) < 0.25);
  assert.ok(Math.abs(res.weibullScale - 10.0) < 0.6);
  assert.ok(res.lrPValue < 0.01);
  assert.ok(res.hazardTrend.includes("Increasing"));
  assert.ok(res.weibullMedianCiLow > 0 && res.weibullMedianCiLow < res.weibullMedian);
  assert.ok(res.weibullMedianCiHigh > res.weibullMedian);
});

check("sweep179 C16: 1 event fits Exponential only; non-positive times refused", () => {
  const one = fitParametricSurvival([
    { time: 5, event: 1 },
    { time: 10, event: 0 },
  ]);
  assert.ok(!("error" in one));
  assert.equal(one.weibullEstimable, false);
  assert.ok(Math.abs(one.expRate - 1 / 15) < 1e-12);
  assert.ok(one.warnings.length > 0);
  assert.ok(
    "error" in
      fitParametricSurvival([
        { time: 0, event: 1 },
        { time: 5, event: 1 },
      ]),
  );
});

check("sweep179 C6/C14: Weibull shape not capped at 100; invalid milestone errors", () => {
  const tight = fitParametricSurvival([9.98, 9.99, 10.0, 10.01, 10.02].map((time) => ({ time, event: 1 as const })));
  assert.ok(!("error" in tight));
  assert.ok(tight.weibullShape > 200, `shape ${tight.weibullShape}`);
  assert.ok(
    "error" in
      fitParametricSurvival(
        [
          { time: 5, event: 1 },
          { time: 8, event: 1 },
          { time: 9, event: 0 },
        ],
        { milestoneTime: -1 },
      ),
  );
});

console.log(`parametric-survival: ${passed} passed`);
