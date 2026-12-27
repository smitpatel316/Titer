import assert from "node:assert/strict";
import { fitBetaRegression } from "../src/stats/xy/beta-regression-suite";

let passed = 0;

// 1. Recovers true b0, b1, high phi, p < 0.01, pseudoR2 > 0.8
const xs = [-2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5];
const trueB0 = -0.3;
const trueB1 = 1.05;
const ys = xs.map((x, i) => {
  const eta = trueB0 + trueB1 * x + (i % 2 === 0 ? 0.05 : -0.05);
  return 1 / (1 + Math.exp(-eta));
});
const fit = fitBetaRegression(xs, ys);
assert.equal(fit.ok, true);
if (fit.ok) {
  assert.ok(Math.abs(fit.b0 - trueB0) < 0.1);
  assert.ok(Math.abs(fit.b1 - trueB1) < 0.1);
  assert.ok(fit.phi > 50);
  assert.ok(fit.pValue < 0.01);
  assert.ok(fit.pseudoR2 > 0.95);
}
passed++;

// 2. Finite logLik, AIC, SE, TableData
if (fit.ok) {
  assert.ok(Number.isFinite(fit.logLik) && Number.isFinite(fit.aic));
  assert.ok(fit.seB0 > 0 && fit.seB1 > 0);
  assert.deepEqual(fit.tableData.columns, ["Parameter", "Estimate", "Details"]);
}
passed++;

// 3. Rejects y<=0, y>=1, <6 rows, zero-variance x, non-finite inputs
assert.equal(fitBetaRegression([1, 2, 3, 4, 5, 6], [0, 0.2, 0.4, 0.6, 0.8, 0.9]).ok, false);
assert.equal(fitBetaRegression([1, 2, 3, 4, 5, 6], [0.1, 0.2, 0.4, 0.6, 0.8, 1.0]).ok, false);
assert.equal(fitBetaRegression([1, 2, 3, 4, 5], [0.1, 0.2, 0.4, 0.6, 0.8]).ok, false);
assert.equal(fitBetaRegression([3, 3, 3, 3, 3, 3], [0.1, 0.2, 0.4, 0.6, 0.8, 0.9]).ok, false);
assert.equal(fitBetaRegression([1, 2, NaN, 4, 5, 6], [0.1, 0.2, 0.4, 0.6, 0.8, 0.9]).ok, false);
passed++;

console.log(`beta-regression-suite: ${passed}/3 checks passed`);
