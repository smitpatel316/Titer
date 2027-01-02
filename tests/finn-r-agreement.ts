import assert from "node:assert/strict";
import { computeFinnRAgreement, parseFinnMatrixText } from "../src/stats/column/finn-r-agreement";

// Restricted variance: all targets rated identically [4,4,4] => MS_w = 0 => Finn r_F = 1 even though ICC is undefined!
const restricted = computeFinnRAgreement({
  ratings: [[4, 4, 4], [4, 4, 4], [4, 4, 4]],
  scalePoints: 5,
});
assert.equal(restricted.ok, true);
if (restricted.ok) {
  assert.equal(restricted.msWithin, 0);
  assert.equal(restricted.finnR, 1);
  assert.equal(restricted.iccOneWay, null);
  assert.equal(restricted.tableData.columns.length, 3);
}

// Known MS_w: 2 targets, 2 raters: [3,5] (var=2) and [3,5] (var=2) => MS_w = 2, sigma_c^2 = (5^2-1)/12 = 2 => r_F = 0
const zero = computeFinnRAgreement({ ratings: [[3, 5], [3, 5]], scalePoints: 5 });
assert.equal(zero.ok, true);
if (zero.ok) {
  assert.ok(Math.abs(zero.msWithin - 2) < 1e-12);
  assert.ok(Math.abs(zero.finnR) < 1e-12);
}

assert.equal(parseFinnMatrixText("4 4").ok, false);
assert.equal(computeFinnRAgreement({ ratings: [[4, 4], [4, 4]], scalePoints: 1 }).ok, false);
console.log("ok   finn-r-agreement tests passed");
