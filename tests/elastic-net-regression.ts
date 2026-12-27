import assert from "node:assert/strict";
import { fitElasticNet } from "../src/stats/multiple/elastic-net-regression";

let passed = 0;

// 1. lambda=0 matches OLS; Lasso (alpha=1) zeros noise; Ridge (alpha=0) shrinks smoothly
let seed = 99;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296 - 0.5;
};
const X: number[][] = [];
const y: number[] = [];
for (let i = 0; i < 30; i++) {
  const x1 = rand() * 4;
  const x2 = rand() * 4;
  const x3 = rand() * 4;
  const x4 = rand() * 4;
  X.push([x1, x2, x3, x4]);
  y.push(1.5 + 3.0 * x1 - 2.0 * x2 + rand() * 0.1);
}

const ols = fitElasticNet(X, y, 0, 1);
const lasso = fitElasticNet(X, y, 0.8, 1);
const ridge = fitElasticNet(X, y, 1.0, 0);
assert.equal(ols.ok, true);
assert.equal(lasso.ok, true);
assert.equal(ridge.ok, true);
if (ols.ok && lasso.ok && ridge.ok) {
  assert.ok(Math.abs(ols.intercept - 1.5) < 0.08);
  assert.ok(Math.abs(ols.coefficients[0] - 3.0) < 0.08);
  assert.ok(Math.abs(ols.coefficients[1] + 2.0) < 0.08);
  assert.ok(lasso.nonZeroCount < 4);
  assert.ok(ridge.nonZeroCount === 4);
  assert.ok(Math.abs(ridge.coefficients[0]) < Math.abs(ols.coefficients[0]));
}
passed++;

// 2. Finite r2, rmse, cvRmse, and TableData
if (ols.ok) {
  assert.ok(ols.r2 > 0.99);
  assert.ok(ols.rmse < 0.1);
  assert.ok(ols.cvRmse !== null && Number.isFinite(ols.cvRmse));
  assert.deepEqual(ols.tableData.columns, ["Term", "Coefficient", "Notes"]);
}
passed++;

// 3. Rejects invalid lambda, alpha, column mismatch, non-finite inputs
assert.equal(fitElasticNet(X, y, -0.1, 0.5).ok, false);
assert.equal(fitElasticNet(X, y, 0.5, 1.5).ok, false);
assert.equal(fitElasticNet([[1, 2], [3], [4, 5]], [1, 2, 3], 0.1, 0.5).ok, false);
assert.equal(fitElasticNet([[1, NaN], [2, 3], [4, 5]], [1, 2, 3], 0.1, 0.5).ok, false);
passed++;

console.log(`elastic-net-regression: ${passed}/3 checks passed`);
