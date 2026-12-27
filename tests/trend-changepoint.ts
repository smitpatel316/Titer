import assert from "node:assert/strict";
import { runTrendChangePointSuite } from "../src/stats/xy/trend-changepoint";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("linear y = 2x + 5 recovers exact Theil-Sen slope = 2, intercept = 5, tau = 1", () => {
  const pts = Array.from({ length: 12 }, (_, i) => ({ x: i + 1, y: 2 * (i + 1) + 5 }));
  const res = runTrendChangePointSuite(pts);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.senSlope - 2.0) < 1e-12);
  assert.ok(Math.abs(res.senIntercept - 5.0) < 1e-12);
  assert.ok(Math.abs(res.kendallTau - 1.0) < 1e-12);
  assert.ok(res.pMk < 0.001);
  assert.equal(res.trendDirection, "Increasing");
});

check("step-change series detects exact Pettitt change-point at index 6", () => {
  const pts = [
    ...Array.from({ length: 6 }, (_, i) => ({ x: i + 1, y: 10 })),
    ...Array.from({ length: 6 }, (_, i) => ({ x: i + 7, y: 25 })),
  ];
  const res = runTrendChangePointSuite(pts);
  assert.ok(!("error" in res));
  assert.equal(res.changePointIndex, 6);
  assert.equal(res.changePointX, 6);
  assert.equal(res.preMedian, 10);
  assert.equal(res.postMedian, 25);
  assert.ok(res.pettittP < 0.05);
});

check("Theil-Sen resists extreme outlier and refuses < 4 points", () => {
  const pts = Array.from({ length: 12 }, (_, i) => ({ x: i + 1, y: 2 * (i + 1) + 5 }));
  pts[11]!.y = 500;
  const res = runTrendChangePointSuite(pts);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.senSlope - 2.0) < 0.05);

  assert.ok(
    "error" in
      runTrendChangePointSuite([
        { x: 1, y: 2 },
        { x: 2, y: 4 },
        { x: 3, y: 6 },
      ]),
  );
});

console.log(`trend-changepoint: ${passed} passed`);
