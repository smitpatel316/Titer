import assert from "node:assert/strict";
import { fitTobitLeftCensored } from "../src/stats/xy/tobit-censored-regression";

let passed = 0;

// 1. Recovers true slope/intercept closer than naive OLS on left-censored data & matches OLS when uncensored
const xs = Array.from({ length: 40 }, (_, i) => -2 + i * 0.15);
const trueB0 = 2.0;
const trueB1 = 1.5;
let seed = 17;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const gauss = () => {
  const u1 = Math.max(rand(), 1e-12);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
};
const ysTrue = xs.map((x) => trueB0 + trueB1 * x + 0.35 * gauss());
const L = 2.0;
const ysCens = ysTrue.map((y) => Math.max(y, L));
const cens = fitTobitLeftCensored(xs, ysCens, L);
assert.equal(cens.ok, true);
if (cens.ok) {
  assert.ok(cens.censoredCount > 8);
  assert.ok(Math.abs(cens.slope - trueB1) < Math.abs(cens.olsSlope - trueB1));
  assert.ok(Math.abs(cens.slope - trueB1) < 0.15);
}

const uncens = fitTobitLeftCensored(xs, ysTrue, -100);
assert.equal(uncens.ok, true);
if (uncens.ok) {
  assert.equal(uncens.censoredCount, 0);
  assert.ok(Math.abs(uncens.slope - uncens.olsSlope) < 1e-5);
  assert.ok(Math.abs(uncens.intercept - uncens.olsIntercept) < 1e-5);
}
passed++;

// 2. Censored %, log-likelihood, and TableData export
if (cens.ok) {
  assert.ok(Number.isFinite(cens.logLik));
  assert.ok(cens.censoredPct > 20 && cens.censoredPct < 70);
  assert.deepEqual(cens.tableData.columns, ["Parameter", "Tobit MLE", "Naive OLS"]);
  assert.equal(cens.tableData.rows.length, 5);
}
passed++;

// 3. Rejects insufficient uncensored rows, non-finite inputs, mismatched lengths
assert.equal(fitTobitLeftCensored([1, 2, 3, 4, 5], [0, 0, 0, 1, 2], 0.5).ok, false);
assert.equal(fitTobitLeftCensored([1, 2, 3], [1, 2, 3], 0).ok, false);
assert.equal(fitTobitLeftCensored([1, 2, 3, 4, 5], [1, 2, NaN, 4, 5], 0).ok, false);
assert.equal(fitTobitLeftCensored([1, 2, 3, 4, 5], [1, 2, 3, 4], 0).ok, false);
passed++;

console.log(`tobit-censored-regression: ${passed}/3 checks passed`);
