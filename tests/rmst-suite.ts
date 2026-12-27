import assert from "node:assert/strict";
import {
  computeRmstComparison,
  parseSurvivalArm,
  type SurvivalObs,
} from "../src/stats/survival/rmst-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("single-event arm yields exact RMST=9.5 and Greenwood variance=0.225", () => {
  const armA = [
    { time: 5, event: 1 as const },
    ...Array.from({ length: 9 }, () => ({ time: 10, event: 0 as const })),
  ];
  const res = computeRmstComparison({ armA, armB: armA, tau: 10 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.armA.rmst - 9.5) < 1e-12);
  assert.ok(Math.abs(res.armA.variance - 0.225) < 1e-12);
  assert.ok(Math.abs(res.armA.se - Math.sqrt(0.225)) < 1e-12);
  assert.ok(Math.abs(res.diff) < 1e-12);
  assert.ok(res.rmstRatio !== null && Math.abs(res.rmstRatio - 1) < 1e-12);
  assert.ok(Math.abs(res.pValue - 1) < 1e-12);
});

check("delayed-separation immuno-oncology arms yield significant positive diff", () => {
  const armA: SurvivalObs[] = [4, 6, 8, 10, 11, 13, 18, 20].map((time) => ({ time, event: 1 }));
  armA.push({ time: 15, event: 0 }, { time: 24, event: 0 });
  const armB = [
    { time: 6, event: 1 as const },
    { time: 12, event: 1 as const },
    { time: 22, event: 1 as const },
    { time: 18, event: 0 as const },
    { time: 20, event: 0 as const },
    ...Array.from({ length: 5 }, () => ({ time: 24, event: 0 as const })),
  ];
  const res = computeRmstComparison({ armA, armB, tau: 24 });
  assert.ok(res.ok);
  assert.ok(res.diff > 4);
  assert.ok(res.pValue < 0.05);
  assert.equal(res.tableData.columns.join(","), "Metric,Estimate,SE,CI Low,CI High,Notes");
});

check("rejects tau beyond follow-up, invalid events, negative time, and blank inputs", () => {
  const arm = [
    { time: 5, event: 1 as const },
    { time: 10, event: 0 as const },
  ];
  assert.equal(computeRmstComparison({ armA: arm, armB: arm, tau: 15 }).ok, false);
  assert.equal(parseSurvivalArm("5, 2\n10, 0").ok, false);
  assert.equal(parseSurvivalArm("-2, 1\n10, 0").ok, false);
  assert.equal(parseSurvivalArm("5, \n10, 0").ok, false);
  assert.equal(parseSurvivalArm("5, 1").ok, false);
});

console.log(`rmst-suite: ${passed} passed`);
