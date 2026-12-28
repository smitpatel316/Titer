import assert from "node:assert/strict";
import { fitMultinomialLogit } from "../src/stats/xy/multinomial-logit-suite";

let passed = 0;

// 1. 3-class overlapping synthetic dataset achieves pseudoR2 > 0.3, accuracy > 70%, ordered slopes
const xs = [
  0.0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0, 3.3,
  3.6, 3.9, 4.2, 4.5, 4.8, 5.1, 0.4, 1.0, 2.2, 2.9, 3.7, 4.6,
];
const ys = [
  0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1,
  2, 1, 2, 2, 2, 2, 0, 0, 1, 1, 2, 2,
];
const fit = fitMultinomialLogit(xs, ys);
assert.equal(fit.ok, true);
if (fit.ok) {
  assert.ok(fit.pseudoR2 > 0.3);
  assert.ok(fit.accuracyPct > 70);
  assert.equal(fit.coefficients.length, 2);
  assert.ok(fit.coefficients[1].slope > fit.coefficients[0].slope);
}
passed++;

// 2. Finite RRR, AIC, llNull, valid TableData
if (fit.ok) {
  assert.ok(fit.llNull < 0 && Number.isFinite(fit.aic));
  assert.ok(fit.coefficients.every((c) => Number.isFinite(c.rrr) && c.rrr > 0));
  assert.deepEqual(fit.tableData.columns, ["Class (vs Ref)", "Intercept", "Slope (β1)", "RRR (exp β1)"]);
}
passed++;

// 3. Rejects <3 classes, non-integers, <9 rows, zero-variance x, non-finite inputs
assert.equal(fitMultinomialLogit([1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 0, 0, 0, 1, 1, 1, 1, 1]).ok, false);
assert.equal(fitMultinomialLogit([1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 0, 0.5, 1, 1, 1, 2, 2, 2]).ok, false);
assert.equal(fitMultinomialLogit([1, 2, 3, 4, 5, 6], [0, 0, 1, 1, 2, 2]).ok, false);
assert.equal(fitMultinomialLogit([2, 2, 2, 2, 2, 2, 2, 2, 2], [0, 0, 0, 1, 1, 1, 2, 2, 2]).ok, false);
assert.equal(fitMultinomialLogit([1, 2, NaN, 4, 5, 6, 7, 8, 9], [0, 0, 0, 1, 1, 1, 2, 2, 2]).ok, false);
passed++;

console.log(`multinomial-logit-suite: ${passed}/3 checks passed`);
