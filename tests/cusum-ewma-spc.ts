import assert from "node:assert/strict";
import { computeCusumEwma, parseSeriesText } from "../src/stats/multiple/cusum-ewma-spc";
let passed = 0;
const flat = computeCusumEwma([10, 10.1, 9.9, 10, 10.1, 9.9, 10, 10], { target: 10, sigma: 0.3 });
assert.equal(flat.ok, true);
if (flat.ok) { assert.equal(flat.cusumSignalIndex, null); assert.equal(flat.ewmaSignalIndex, null); }
passed++;
const shifted = computeCusumEwma(
  [10.1, 9.9, 10.2, 10.0, 9.8, 10.1, 10.3, 10.6, 10.8, 11.0, 11.2, 11.1, 11.3, 11.5],
  { target: 10, sigma: 0.3 },
);
assert.equal(shifted.ok, true);
if (shifted.ok) {
  assert.ok(shifted.cusumSignalIndex !== null && shifted.cusumSignalIndex <= 14);
  assert.ok(shifted.ewmaSignalIndex !== null);
  assert.ok(shifted.ewma[13] > 10.5);
}
passed++;
const down = computeCusumEwma([10, 10, 9.5, 9.4, 9.3, 9.2, 9.1, 9.0], { target: 10, sigma: 0.3 });
assert.equal(down.ok, true);
if (down.ok) assert.ok(down.cusumMinus[7] > 5);
passed++;
assert.equal(computeCusumEwma([1, 2], { target: 1, sigma: 1 }).ok, false);
assert.equal(computeCusumEwma([1, 2, 3], { target: 1, sigma: 0 }).ok, false);
assert.equal(computeCusumEwma([1, 2, 3], { target: 1, sigma: 1, lambda: 0 }).ok, false);
assert.equal(parseSeriesText("1, x, 3").ok, false);
passed++;

// CodeRabbit #817: tiny lambda keeps nonzero EWMA limits (no false
// signal); tableData keeps full precision at small magnitudes.
const tinyLambda = computeCusumEwma([1, 1, 1], { target: 0, sigma: 1, lambda: 1e-17 });
assert.equal(tinyLambda.ok, true);
if (tinyLambda.ok) {
  assert.ok(tinyLambda.ewmaUcl[0] > 0);
  assert.equal(tinyLambda.ewmaSignalIndex, null);
}
const small = computeCusumEwma([1e-6, 2e-6, 3e-6], { target: 0, sigma: 1e-6 });
assert.equal(small.ok, true);
if (small.ok) assert.ok(small.tableData.rows[0][1] !== "0.0000" && Number(small.tableData.rows[0][1]) === 1e-6);
passed++;
console.log(`cusum-ewma-spc: ${passed}/5 checks passed`);
