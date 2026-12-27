import assert from "node:assert/strict";
import { fitPowerTransform, parseNumericSeries } from "../src/stats/xy/box-cox-yeo-johnson";

// Check 1: Exponential/lognormal-like positive series recovers lambda near 0, 0 in CI, and reduces JB
const expVals = [
  1.1, 1.4, 1.8, 2.2, 2.7, 3.1, 3.8, 4.5, 5.4, 6.8,
  8.2, 10.5, 13.4, 17.9, 24.6, 33.1, 48.2, 71.0, 104.5, 152.3,
];
const bc = fitPowerTransform(expVals, "box-cox");
assert.equal(bc.ok, true);
assert.ok(Math.abs(bc.lambdaHat) < 0.25, `expected lambda near 0, got ${bc.lambdaHat}`);
assert.ok(bc.ciLow <= 0 && bc.ciHigh >= 0, `expected 0 in CI [${bc.ciLow}, ${bc.ciHigh}]`);
assert.equal(bc.recommendedLambda, 0);
assert.ok(bc.jbAfter < bc.jbBefore, `expected JB drop: ${bc.jbBefore} -> ${bc.jbAfter}`);

// Check 2: Yeo–Johnson handles zero and negative values cleanly
const signedVals = [-12.3, -5.1, -2.0, -0.4, 0, 0.5, 1.3, 2.8, 5.6, 11.2, 24.0, 52.5];
const yj = fitPowerTransform(signedVals, "yeo-johnson");
assert.equal(yj.ok, true);
assert.equal(yj.method, "yeo-johnson");
assert.ok(Number.isFinite(yj.lambdaHat));
assert.ok(yj.ciLow <= yj.lambdaHat && yj.lambdaHat <= yj.ciHigh);

// Check 3: Box–Cox rejects zero/negative values and short/invalid inputs
assert.equal(fitPowerTransform([-1, 2, 3, 4, 5], "box-cox").ok, false);
assert.equal(fitPowerTransform([0, 2, 3, 4, 5], "box-cox").ok, false);
assert.equal(fitPowerTransform([1, 2, 3, 4], "box-cox").ok, false);
assert.equal(parseNumericSeries("1, 2, foo, 4, 5").ok, false);
assert.equal(parseNumericSeries("   ").ok, false);

console.log("box-cox-yeo-johnson: 3/3 checks passed");
