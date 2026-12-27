import assert from "node:assert/strict";
import {
  computeProportionCis,
  runCochranArmitageTrend,
} from "../src/stats/contingency/proportion-trend";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Wilson, Agresti-Coull, and Clopper-Pearson CIs handle interior and boundary counts", () => {
  const res = computeProportionCis({ successes: 15, trials: 20, nullP: 0.5 });
  assert.ok(!("error" in res));
  assert.equal(res.pHat, 0.75);
  assert.ok(res.wilsonLow > 0.5 && res.wilsonHigh < 0.92);
  assert.ok(res.clopperPearsonLow < res.wilsonLow);
  assert.ok(res.exactBinomialP !== null && res.exactBinomialP < 0.05);

  const zero = computeProportionCis({ successes: 0, trials: 10 });
  assert.ok(!("error" in zero));
  assert.equal(zero.clopperPearsonLow, 0);
  assert.ok(zero.clopperPearsonHigh > 0.25);

  const full = computeProportionCis({ successes: 10, trials: 10 });
  assert.ok(!("error" in full));
  assert.equal(full.clopperPearsonHigh, 1);
});

check("Cochran-Armitage detects increasing dose-response trend and refuses invalid inputs", () => {
  const trend = runCochranArmitageTrend([
    { label: "D0", score: 0, events: 2, total: 20 },
    { label: "D1", score: 1, events: 6, total: 20 },
    { label: "D2", score: 2, events: 11, total: 20 },
    { label: "D3", score: 3, events: 16, total: 20 },
  ]);
  assert.ok(!("error" in trend));
  assert.equal(trend.direction, "increasing");
  assert.ok(trend.zStat > 4);
  assert.ok(trend.pValue < 0.0001);
  assert.equal(trend.significant, true);

  assert.ok("error" in computeProportionCis({ successes: 5, trials: 4 }));
  // Two ordered groups is a valid Cochran-Armitage design; one is not.
  assert.ok(
    !("error" in
      runCochranArmitageTrend([
        { label: "A", score: 0, events: 1, total: 10 },
        { label: "B", score: 1, events: 2, total: 10 },
      ])),
  );
  assert.ok(
    "error" in
      runCochranArmitageTrend([{ label: "A", score: 0, events: 1, total: 10 }]),
  );
});

console.log(`\n${passed}/2 checks passed.`);
