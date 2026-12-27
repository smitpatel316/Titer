// Sweep 182 Lane B pins (UNRUN — code-reading cycle; do not claim executed).
import assert from "node:assert/strict";
import { fitOrdinalLogistic } from "../../src/stats/xy/ordinal-logistic-suite";
import { fitBetaRegression } from "../../src/stats/xy/beta-regression-suite";
import { fitFirthLogistic } from "../../src/stats/xy/firth-logistic-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

const ordX = [
  0.0, 0.0, 0.0, 0.5, 0.5, 0.5, 1.0, 1.0, 1.0, 1.5, 1.5, 1.5,
  2.0, 2.0, 2.0, 2.5, 2.5, 2.5, 3.0, 3.0, 3.0, 3.5, 3.5, 3.5,
  4.0, 4.0, 4.0, 4.5, 4.5, 4.5, 5.0, 5.0, 5.0, 5.5, 5.5, 5.5,
];
const ordY = [
  0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1,
  0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2,
  1, 1, 2, 1, 2, 2, 1, 2, 2, 2, 2, 2,
];

check("ordinal SE/z/p are scale-invariant under x rescaling by 1e6 and 1e-6", () => {
  const base = fitOrdinalLogistic(ordX, ordY);
  assert.ok(base.ok);
  for (const s of [1e6, 1e-6]) {
    const scaled = fitOrdinalLogistic(ordX.map((x) => x * s), ordY);
    assert.ok(scaled.ok);
    assert.ok(Math.abs(scaled.beta - base.beta / s) <= 0.01 * Math.abs(base.beta / s));
    assert.ok(Math.abs(scaled.seBeta - base.seBeta / s) <= 0.01 * (base.seBeta / s));
    assert.ok(Math.abs(scaled.zStat - base.zStat) <= 0.01 * Math.abs(base.zStat));
    assert.ok(Math.abs(scaled.pValue - base.pValue) < 0.01);
    assert.ok(Number.isFinite(scaled.oddsRatio));
    assert.ok(scaled.orCiLow <= scaled.oddsRatio && scaled.oddsRatio <= scaled.orCiHigh);
  }
});

check("ordinal (quasi-)separated levels are refused, not a diverging slope with p=1", () => {
  const xs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  assert.equal(fitOrdinalLogistic(xs, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]).ok, false);
  assert.equal(fitOrdinalLogistic(xs, [2, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0]).ok, false);
});

check("ordinal saturated design (n <= number of levels) is refused", () => {
  const xs = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  assert.equal(fitOrdinalLogistic(xs, [0, 2, 1, 4, 3, 6, 5, 8, 7]).ok, false);
});

const betaX = [-2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5];
const betaY = betaX.map((x, i) => {
  const eta = -0.3 + 1.05 * x + (i % 2 === 0 ? 0.05 : -0.05);
  return 1 / (1 + Math.exp(-eta));
});

check("beta SE/z/p/phi are scale-invariant under x rescaling by 1e6 and 1e-6", () => {
  const base = fitBetaRegression(betaX, betaY);
  assert.ok(base.ok);
  for (const s of [1e6, 1e-6]) {
    const scaled = fitBetaRegression(betaX.map((x) => x * s), betaY);
    assert.ok(scaled.ok);
    assert.ok(Math.abs(scaled.b1 - base.b1 / s) <= 0.01 * Math.abs(base.b1 / s));
    assert.ok(Math.abs(scaled.seB1 - base.seB1 / s) <= 0.01 * (base.seB1 / s));
    assert.ok(scaled.seB0 > 0 && scaled.seB1 > 0);
    assert.ok(Math.abs(scaled.zB1 - base.zB1) <= 0.01 * Math.abs(base.zB1));
    assert.ok(Math.abs(scaled.phi - base.phi) <= 0.01 * base.phi);
  }
});

check("beta all-identical y is refused (phi diverges), not phi at the search cap", () => {
  assert.equal(
    fitBetaRegression([1, 2, 3, 4, 5, 6, 7, 8], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]).ok,
    false,
  );
});

check("firth OR CI stays finite and ordered when |b1| > 50 from tiny x scale", () => {
  const xs = [0.001, 0.002, 0.003, 0.004, 0.005, 0.006, 0.007, 0.008, 0.009, 0.01];
  for (const ys of [
    [0, 0, 0, 0, 0, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
  ]) {
    const fit = fitFirthLogistic(xs, ys);
    assert.ok(fit.ok && Math.abs(fit.b1) > 50);
    assert.ok(Number.isFinite(fit.oddsRatio));
    assert.ok(fit.orCiLow <= fit.oddsRatio && fit.oddsRatio <= fit.orCiHigh);
  }
});

check("firth quasi-complete separation (shared boundary x) is flagged", () => {
  const fit = fitFirthLogistic([1, 2, 3, 3, 4, 5, 6, 7], [0, 0, 0, 1, 1, 1, 1, 1]);
  assert.ok(fit.ok && fit.completeSeparation);
});

check("firth llPenalized is the raw-x penalized log-likelihood", () => {
  const xs = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((x) => x + 100);
  const ys = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
  const fit = fitFirthLogistic(xs, ys);
  assert.ok(fit.ok);
  let ll = 0;
  let i00 = 0;
  let i01 = 0;
  let i11 = 0;
  for (let i = 0; i < xs.length; i++) {
    const p = 1 / (1 + Math.exp(-(fit.b0 + fit.b1 * xs[i])));
    const w = p * (1 - p);
    ll += ys[i] * Math.log(p) + (1 - ys[i]) * Math.log(1 - p);
    i00 += w;
    i01 += w * xs[i];
    i11 += w * xs[i] * xs[i];
  }
  const expected = ll + 0.5 * Math.log(i00 * i11 - i01 * i01);
  assert.ok(Math.abs(fit.llPenalized - expected) < 1e-6);
});

console.log(`sweep182 stats-b: ${passed}/8 checks passed`);
