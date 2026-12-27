import assert from "node:assert/strict";
import { fitOrdinalLogistic } from "../src/stats/xy/ordinal-logistic-suite";

let passed = 0;

// 1. Recovers positive beta, OR > 1, p < 0.01, pseudoR2 > 0.2, ordered cutpoints
const xs = [
  0.0, 0.0, 0.0, 0.5, 0.5, 0.5, 1.0, 1.0, 1.0, 1.5, 1.5, 1.5,
  2.0, 2.0, 2.0, 2.5, 2.5, 2.5, 3.0, 3.0, 3.0, 3.5, 3.5, 3.5,
  4.0, 4.0, 4.0, 4.5, 4.5, 4.5, 5.0, 5.0, 5.0, 5.5, 5.5, 5.5,
];
const ys = [
  0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1,
  0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2,
  1, 1, 2, 1, 2, 2, 1, 2, 2, 2, 2, 2,
];
const fit = fitOrdinalLogistic(xs, ys);
assert.equal(fit.ok, true);
if (fit.ok) {
  assert.ok(fit.beta > 0 && fit.oddsRatio > 1);
  assert.ok(fit.pValue < 0.01);
  assert.ok(fit.pseudoR2 > 0.2);
  assert.equal(fit.thresholds.length, 2);
  assert.ok(fit.thresholds[0] < fit.thresholds[1]);
}
passed++;

// 2. Finite null baseline pseudoR2, AIC, 95% CI, TableData
if (fit.ok) {
  assert.ok(fit.llNull < 0 && Number.isFinite(fit.aic));
  assert.ok(fit.orCiLow < fit.oddsRatio && fit.oddsRatio < fit.orCiHigh);
  assert.deepEqual(fit.tableData.columns, ["Parameter", "Estimate", "Details"]);
}
passed++;

// 3. Rejects <3 levels, non-integers, zero-variance x, non-finite inputs
assert.equal(fitOrdinalLogistic([1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 0, 0, 0, 1, 1, 1, 1, 1]).ok, false);
assert.equal(fitOrdinalLogistic([1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 0, 0.5, 1, 1, 1, 2, 2, 2]).ok, false);
assert.equal(fitOrdinalLogistic([5, 5, 5, 5, 5, 5, 5, 5, 5], [0, 0, 0, 1, 1, 1, 2, 2, 2]).ok, false);
assert.equal(fitOrdinalLogistic([1, 2, NaN, 4, 5, 6, 7, 8, 9], [0, 0, 0, 1, 1, 1, 2, 2, 2]).ok, false);
passed++;

console.log(`ordinal-logistic-suite: ${passed}/3 checks passed`);
