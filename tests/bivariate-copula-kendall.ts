import assert from "node:assert/strict";
import { fitBivariateCopulas } from "../src/stats/xy/bivariate-copula-kendall";

let passed = 0;

// 1. Strong positive monotone dependence yields tau > 0.7, finite logLiks, positive tail deps
const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const ys = [1.1, 1.9, 3.2, 3.8, 5.1, 6.2, 6.9, 8.1, 9.0, 10.9, 10.3, 12.1]; // one discordant pair: |tau|<1 (sweep184 refuses perfect monotone)
const pos = fitBivariateCopulas(xs, ys);
assert.equal(pos.ok, true);
if (pos.ok) {
  assert.ok(pos.kendallTau > 0.7);
  assert.ok(Number.isFinite(pos.gaussian.logLik));
  assert.ok(pos.clayton !== null && pos.clayton.lambdaLower > 0 && Number.isFinite(pos.clayton.logLik));
  assert.ok(pos.gumbel !== null && pos.gumbel.lambdaUpper > 0 && Number.isFinite(pos.gumbel.logLik));
}
passed++;

// 2. Negative dependence fits Gaussian with rho < 0 cleanly (clayton = gumbel = null)
const ysNeg = ys.slice().reverse();
const neg = fitBivariateCopulas(xs, ysNeg);
assert.equal(neg.ok, true);
if (neg.ok) {
  assert.ok(neg.gaussian.param < 0);
  assert.equal(neg.clayton, null);
  assert.equal(neg.gumbel, null);
  assert.equal(neg.bestFamily, "Gaussian");
  assert.deepEqual(neg.tableData.columns, ["Copula", "Param", "Log-Lik", "AIC", "Tail λL / λU"]);
}
passed++;

// 3. Rejects <8 rows, constant x or y, non-finite inputs
assert.equal(fitBivariateCopulas([1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7]).ok, false);
assert.equal(fitBivariateCopulas([5, 5, 5, 5, 5, 5, 5, 5], [1, 2, 3, 4, 5, 6, 7, 8]).ok, false);
assert.equal(fitBivariateCopulas([1, 2, NaN, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8]).ok, false);
passed++;

console.log(`bivariate-copula-kendall: ${passed}/3 checks passed`);
