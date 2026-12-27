import assert from "node:assert/strict";
import {
  fitQuantileRegression,
  parseQuantilePoints,
} from "../src/stats/xy/quantile-regression";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("L1 median regression resists massive outlier (y=300 at x=11)", () => {
  const pts = Array.from({ length: 11 }, (_, i) => {
    const x = i + 1;
    return { x, y: i === 10 ? 300 : 2 + 3 * x };
  });
  const res = fitQuantileRegression({ points: pts, tau: 0.5, nBoot: 200, seed: 42 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.slope - 3) < 1e-6);
  assert.ok(Math.abs(res.intercept - 2) < 1e-6);
  assert.ok(res.olsSlope > 15);
});

check("heteroscedastic fan produces ordered slopes q10 < q50 < q90 and repeats deterministically", () => {
  const pts = [];
  for (let x = 1; x <= 8; x++) {
    pts.push({ x, y: 10 + 1 * x });
    pts.push({ x, y: 10 + 2 * x });
    pts.push({ x, y: 10 + 3 * x });
  }
  const r10 = fitQuantileRegression({ points: pts, tau: 0.1, nBoot: 200, seed: 11 });
  const r50 = fitQuantileRegression({ points: pts, tau: 0.5, nBoot: 200, seed: 11 });
  const r90 = fitQuantileRegression({ points: pts, tau: 0.9, nBoot: 200, seed: 11 });
  const r50b = fitQuantileRegression({ points: pts, tau: 0.5, nBoot: 200, seed: 11 });
  assert.ok(r10.ok && r50.ok && r90.ok && r50b.ok);
  assert.ok(r10.slope < r50.slope && r50.slope < r90.slope);
  assert.ok(Math.abs(r10.slope - 1) < 1e-6);
  assert.ok(Math.abs(r50.slope - 2) < 1e-6);
  assert.ok(Math.abs(r90.slope - 3) < 1e-6);
  assert.ok(r50.pseudoR1 > 0.35);
  assert.equal(r50.ciSlopeLow, r50b.ciSlopeLow);
  assert.equal(r50.ciSlopeHigh, r50b.ciSlopeHigh);
});

check("rejects out-of-range tau, constant x, too few points, and invalid text", () => {
  const pts = [
    { x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }, { x: 4, y: 8 }, { x: 5, y: 10 },
  ];
  assert.equal(fitQuantileRegression({ points: pts, tau: 0.01 }).ok, false);
  assert.equal(fitQuantileRegression({ points: pts, tau: 0.99 }).ok, false);
  assert.equal(fitQuantileRegression({ points: pts.slice(0, 4) }).ok, false);
  assert.equal(fitQuantileRegression({ points: pts.map((p) => ({ x: 5, y: p.y })) }).ok, false);
  assert.equal(parseQuantilePoints("").ok, false);
  assert.equal(parseQuantilePoints("1,2\n2,bad\n3,4\n4,5\n5,6").ok, false);
});

console.log(`quantile-regression: ${passed} passed`);
