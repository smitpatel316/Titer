import assert from "node:assert/strict";
import {
  fitSegmentedRegression,
  parseSegmentedPoints,
} from "../src/stats/xy/segmented-regression";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("noiseless broken-stick recovers exact breakpoint 5.5, slope1=1, slope2=4", () => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const x = i + 1;
    return { x, y: 10 + x + 3 * Math.max(0, x - 5.5) };
  });
  const res = fitSegmentedRegression({ points });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.breakpoint - 5.5) < 1e-6);
  assert.ok(Math.abs(res.slope1 - 1) < 1e-6);
  assert.ok(Math.abs(res.slope2 - 4) < 1e-6);
  assert.ok(Math.abs(res.r2Segmented - 1) < 1e-12);
  assert.equal(res.preferredModel, "segmented");
});

check("noisy broken-stick favors segmented; pure linear favors linear", () => {
  const noise = [0.15, -0.15, 0.1, -0.1, 0.12, -0.12, 0.14, -0.14, 0.1, -0.1, 0.12, -0.12];
  const broken = Array.from({ length: 12 }, (_, i) => {
    const x = i + 1;
    return { x, y: 10 + 0.5 * x + 3.0 * Math.max(0, x - 6.0) + noise[i] };
  });
  const rSeg = fitSegmentedRegression({ points: broken });
  assert.ok(rSeg.ok);
  assert.ok(Math.abs(rSeg.breakpoint - 6.0) < 0.3);
  assert.ok(rSeg.pBreakpoint < 0.001);
  assert.ok(rSeg.deltaAicc > 10);
  assert.ok(rSeg.breakpointCiLow <= rSeg.breakpoint && rSeg.breakpoint <= rSeg.breakpointCiHigh);
  assert.equal(rSeg.preferredModel, "segmented");

  const linear = Array.from({ length: 12 }, (_, i) => {
    const x = i + 1;
    return { x, y: 5 + 2 * x + noise[i] };
  });
  const rLin = fitSegmentedRegression({ points: linear });
  assert.ok(rLin.ok);
  assert.equal(rLin.preferredModel, "linear");
  assert.ok(rLin.pBreakpoint > 0.1);
});

check("rejects too few points, <4 distinct x, non-finite values, and invalid text", () => {
  assert.equal(fitSegmentedRegression({ points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] }).ok, false);
  const fewDistinct = [
    { x: 1, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 3 },
    { x: 2, y: 4 }, { x: 3, y: 5 }, { x: 3, y: 6 }, { x: 3, y: 7 },
  ];
  assert.equal(fitSegmentedRegression({ points: fewDistinct }).ok, false);
  assert.equal(parseSegmentedPoints("").ok, false);
  assert.equal(parseSegmentedPoints("1,2\n2,bad\n3,4\n4,5\n5,6\n6,7\n7,8").ok, false);
});

console.log(`segmented-regression: ${passed} passed`);
