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

// CodeRabbit #817: PB excludes -1 slopes, retains vertical pairs,
// averages even central slopes; Deming root is cancellation-stable.
const pbExcl = computeDemingPassingBablok([1, 2, 3], [3, 2, 4]);
assert.equal(pbExcl.ok, true);
if (pbExcl.ok) assert.ok(Math.abs(pbExcl.passingBablokSlope - 1.25) < 1e-12);
const pbVert = computeDemingPassingBablok([1, 1, 1, 2, 3], [1, 2, 3, 4, 5]);
assert.equal(pbVert.ok, true);
if (pbVert.ok) assert.ok(Math.abs(pbVert.passingBablokSlope - 2) < 1e-12);
const pbEven = computeDemingPassingBablok([1, 2, 3, 4], [1, 2, 4, 8]);
assert.equal(pbEven.ok, true);
if (pbEven.ok) assert.ok(Math.abs(pbEven.passingBablokSlope - 13 / 6) < 1e-12);
const tiny = computeDemingPassingBablok([1, 2, 3], [1e-9, 2e-9, 3e-9]);
assert.equal(tiny.ok, true);
if (tiny.ok) for (const d of tiny.deming) assert.ok(Math.abs(d.slope - 1e-9) / 1e-9 < 1e-6, `${d.slope}`);
passed++;
console.log(`deming-passing-bablok: ${passed}/4 checks passed`);
