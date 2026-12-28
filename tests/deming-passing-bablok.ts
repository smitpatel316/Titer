import assert from "node:assert/strict";
import { computeDemingPassingBablok, parsePairsText } from "../src/stats/multiple/deming-passing-bablok";
let passed = 0;
const xs = [1, 2, 3, 4, 5, 6, 7, 8];
const exact = computeDemingPassingBablok(xs, xs.map((x) => 2 * x + 1));
assert.equal(exact.ok, true);
if (exact.ok) {
  for (const d of exact.deming) assert.ok(Math.abs(d.slope - 2) < 1e-9);
  assert.ok(Math.abs(exact.passingBablokSlope - 2) < 1e-12);
  assert.ok(Math.abs(exact.passingBablokIntercept - 1) < 1e-12);
}
passed++;
const noisy = computeDemingPassingBablok(
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [1.2, 2.1, 3.4, 4.2, 5.6, 6.4, 7.7, 8.5, 9.8, 10.6],
);
assert.equal(noisy.ok, true);
if (noisy.ok) {
  // Slope decreases as lambda (y-error share) grows; OLS is the lambda->inf limit.
  assert.ok(noisy.deming[0].slope > noisy.deming[4].slope);
  assert.ok(noisy.olsSlope < noisy.deming[4].slope);
  assert.ok(noisy.passingBablokSlope > 0.9 && noisy.passingBablokSlope < 1.2);
}
passed++;
assert.equal(computeDemingPassingBablok([1, 1, 1], [2, 3, 4]).ok, false);
assert.equal(computeDemingPassingBablok([1, 2], [2, 4]).ok, false);
assert.equal(computeDemingPassingBablok(xs, xs, [0]).ok, false);
assert.equal(parsePairsText("1, 2, 3").ok, false);
passed++;
console.log(`deming-passing-bablok: ${passed}/3 checks passed`);
