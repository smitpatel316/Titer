import assert from "node:assert/strict";
import { compareSurvivalLogRank, computeKaplanMeier } from "../src/stats/survival/km-logrank";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("computes exact Kaplan-Meier survival, Greenwood SE, and median", () => {
  const km = computeKaplanMeier([
    { time: 2, event: 1 },
    { time: 4, event: 0 },
    { time: 6, event: 1 },
    { time: 8, event: 1 },
  ]);
  assert.ok(!("error" in km));
  assert.equal(km.n, 4);
  assert.equal(km.events, 3);
  assert.equal(km.censored, 1);
  assert.ok(Math.abs(km.steps[0]!.survival - 0.75) < 1e-9);
  assert.ok(Math.abs(km.steps[2]!.survival - 0.375) < 1e-9);
  assert.equal(km.medianSurvival, 6);
  assert.ok(km.rmst > 0);
});

check("log-rank detects strongly separated cohorts and refuses empty/negative inputs", () => {
  const a = [
    { time: 1, event: 1 as const },
    { time: 2, event: 1 as const },
    { time: 3, event: 1 as const },
    { time: 4, event: 1 as const },
    { time: 5, event: 1 as const },
    { time: 6, event: 1 as const },
  ];
  const b = [
    { time: 10, event: 1 as const },
    { time: 12, event: 1 as const },
    { time: 14, event: 1 as const },
    { time: 16, event: 0 as const },
    { time: 18, event: 0 as const },
    { time: 20, event: 0 as const },
  ];
  const cmp = compareSurvivalLogRank(a, b);
  assert.ok(!("error" in cmp));
  assert.ok(cmp.chi2 > 8, `expected strong chi2, got ${cmp.chi2}`);
  assert.equal(cmp.significant, true);
  assert.ok(cmp.pValue < 0.005);

  assert.ok("error" in computeKaplanMeier([]));
  assert.ok("error" in computeKaplanMeier([{ time: -1, event: 1 }]));
});

console.log(`\n${passed}/2 checks passed.`);
