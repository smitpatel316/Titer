import assert from "node:assert/strict";
import { computeSpatialAutocorr } from "../src/stats/multiple/moran-spatial-autocorr";

let passed = 0;

// 1. Strong spatial cluster / gradient yields I > 0.4, C < 0.7, p < 0.01, "Clustered"
const xs: number[] = [];
const ys: number[] = [];
const clusterVals: number[] = [];
const checkerVals: number[] = [];
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 4; c++) {
    xs.push(c);
    ys.push(r);
    clusterVals.push(c < 2 ? 1 : 9);
    checkerVals.push((r + c) % 2 === 0 ? 1 : 9);
  }
}
const cl = computeSpatialAutocorr(xs, ys, clusterVals, 3);
assert.equal(cl.ok, true);
if (cl.ok) {
  assert.ok(cl.moranI > 0.4);
  assert.ok(cl.gearyC < 0.7);
  assert.ok(cl.pValue < 0.01);
  assert.equal(cl.pattern, "Clustered");
}
passed++;

// 2. Alternating checkerboard yields I < E[I], C > 1.0, valid TableData
const ch = computeSpatialAutocorr(xs, ys, checkerVals, 3);
assert.equal(ch.ok, true);
if (ch.ok) {
  assert.ok(ch.moranI < ch.expectedI);
  assert.ok(ch.gearyC > 1.0);
  assert.deepEqual(ch.tableData.columns, ["Metric", "Value", "Notes"]);
}
passed++;

// 3. Rejects <5 points, duplicate coords, zero variance, non-finite
assert.equal(computeSpatialAutocorr([0, 1, 2, 3], [0, 0, 0, 0], [1, 2, 3, 4]).ok, false);
assert.equal(computeSpatialAutocorr([0, 0, 1, 2, 3], [0, 0, 1, 2, 3], [1, 2, 3, 4, 5]).ok, false);
assert.equal(computeSpatialAutocorr([0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [5, 5, 5, 5, 5]).ok, false);
assert.equal(computeSpatialAutocorr([0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [1, NaN, 3, 4, 5]).ok, false);
passed++;

console.log(`moran-spatial-autocorr: ${passed}/3 checks passed`);
