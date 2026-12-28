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
console.log(`cusum-ewma-spc: ${passed}/4 checks passed`);
