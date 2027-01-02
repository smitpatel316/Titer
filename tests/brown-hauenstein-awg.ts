import assert from "node:assert/strict";
import { computeBrownHauensteinAwg, parseBrownHauensteinRatingsText } from "../src/stats/column/brown-hauenstein-awg";

const split = computeBrownHauensteinAwg({ ratings: [1, 1, 5, 5], scaleMin: 1, scaleMax: 5 });
assert.equal(split.ok, true);
if (split.ok) {
  assert.ok(Math.abs(split.awg - -1) < 1e-12);
  assert.equal(split.inFeasibleMeanRange, true);
}

const cons = computeBrownHauensteinAwg({ ratings: [3, 3, 3, 3], scaleMin: 1, scaleMax: 5 });
assert.equal(cons.ok, true);
if (cons.ok) assert.ok(Math.abs(cons.awg - 1) < 1e-12);

const a1 = computeBrownHauensteinAwg({ ratings: [4, 4, 5, 4, 3, 4], scaleMin: 1, scaleMax: 5 });
const a2 = computeBrownHauensteinAwg({ ratings: [14, 14, 16, 14, 12, 14], scaleMin: 8, scaleMax: 16 });
assert.equal(a1.ok, true);
assert.equal(a2.ok, true);
if (a1.ok && a2.ok) {
  assert.ok(Math.abs(a1.awg - a2.awg) < 1e-12);
  assert.equal(a1.tableData.columns.length, 3);
}

// Sweep210: unanimous endpoint ratings are perfect agreement, not an error.
const endpoint = computeBrownHauensteinAwg({ ratings: [5, 5, 5], scaleMin: 1, scaleMax: 5 });
assert.equal(endpoint.ok, true);
if (endpoint.ok) assert.equal(endpoint.awg, 1);
assert.equal(computeBrownHauensteinAwg({ ratings: [1, 6], scaleMin: 1, scaleMax: 5 }).ok, false);
assert.equal(computeBrownHauensteinAwg({ ratings: [3, 3], scaleMin: 5, scaleMax: 1 }).ok, false);
assert.equal(parseBrownHauensteinRatingsText("4").ok, false);
console.log("ok   brown-hauenstein-awg tests passed");
