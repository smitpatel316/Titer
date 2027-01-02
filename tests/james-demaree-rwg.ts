import assert from "node:assert/strict";
import { computeJamesDemareeRwg, parseJamesDemareeVarsText } from "../src/stats/column/james-demaree-rwg";

const r1 = computeJamesDemareeRwg({ itemVariances: [0.5], scalePoints: 5 });
assert.equal(r1.ok, true);
if (r1.ok) {
  assert.equal(r1.itemCount, 1);
  assert.equal(r1.nullUniformVariance, 2);
  assert.ok(Math.abs(r1.rwgRaw - 0.75) < 1e-12);
  assert.ok(Math.abs(r1.rwgJ - 0.75) < 1e-12);
  assert.equal(r1.exceedsNullVariance, false);
}

const r4 = computeJamesDemareeRwg({ itemVariances: [0.5, 0.5, 0.5, 0.5], scalePoints: 5 });
assert.equal(r4.ok, true);
if (r4.ok) {
  assert.ok(Math.abs(r4.rwgJ - 12 / 13) < 1e-12);
  assert.equal(r4.tableData.columns.length, 3);
}

const rOor = computeJamesDemareeRwg({ itemVariances: [3.0, 3.0, 3.0], scalePoints: 5 });
assert.equal(rOor.ok, true);
if (rOor.ok) {
  assert.equal(rOor.exceedsNullVariance, true);
  assert.equal(rOor.rwgTruncated, 0);
  assert.equal(rOor.rwgJ, 0);
  assert.ok(rOor.rwgRaw < 0);
}

const rHuge = computeJamesDemareeRwg({ itemVariances: [1e305, 1e305], scalePoints: 5 });
assert.equal(rHuge.ok, true);
if (rHuge.ok) assert.equal(rHuge.exceedsNullVariance, true);

assert.equal(parseJamesDemareeVarsText("").ok, false);
assert.equal(parseJamesDemareeVarsText("-0.1 0.5").ok, false);
assert.equal(computeJamesDemareeRwg({ itemVariances: [0.5], scalePoints: 1 }).ok, false);
assert.equal(computeJamesDemareeRwg({ itemVariances: [0.5], scalePoints: 5.5 }).ok, false);
console.log("ok   james-demaree-rwg tests passed");
