import assert from "node:assert/strict";
import { computeBlandAltman, parsePairsText } from "../src/stats/multiple/bland-altman-proportional";
let passed = 0;
// Exact proportional bias: y = 1.1x => diff = 0.1x, mean = 1.05x,
// slope = 0.1/1.05, intercept 0, perfect diff-mean correlation.
const xs = [10, 20, 30, 40, 50, 60];
const r = computeBlandAltman(xs, xs.map((x) => 1.1 * x));
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.bias - 3.5) < 1e-12);
  assert.ok(Math.abs(r.proportionalSlope - 0.1 / 1.05) < 1e-12);
  assert.ok(Math.abs(r.proportionalIntercept) < 1e-9);
  assert.ok(Math.abs(r.correlationDiffMean - 1) < 1e-12);
  assert.ok(r.loaLower < r.bias && r.bias < r.loaUpper);
  assert.equal(r.pctWithinLoa, 100);
}
passed++;
// Constant offset: bias exact, slope ~0.
const c = computeBlandAltman([1, 2, 3, 4, 5, 6], [3.1, 3.9, 5.2, 5.8, 7.1, 7.9]);
assert.equal(c.ok, true);
if (c.ok) assert.ok(Math.abs(c.bias - 2) < 1e-12 && Math.abs(c.proportionalSlope) < 0.05);
passed++;
assert.equal(computeBlandAltman([1, 2, 3], [1, 2, 3]).ok, false);
assert.equal(computeBlandAltman([1, 2, 3, 4, 5], [2, 3, 4, 5, 6]).ok, false); // zero-variance diffs
assert.equal(parsePairsText("1, x").ok, false);
assert.equal(parsePairsText("1, 2, 3").ok, false);
passed++;
console.log(`bland-altman-proportional: ${passed}/3 checks passed`);
