import assert from "node:assert/strict";
import { computeDunnCluster, parseDunnGroupsText } from "../src/stats/column/dunn-cluster-index";

// [0, 2] diam=2, [10, 12] diam=2 -> single sep = 8 -> D = 4; centroid sep = 10 -> D = 5
const single = computeDunnCluster({ groups: [[0, 2], [10, 12]], linkageMode: "single" });
assert.equal(single.ok, true);
if (single.ok) {
  assert.ok(Math.abs(single.dunnIndex - 4) < 1e-12);
  assert.equal(single.tableData.columns.length, 3);
}

const cent = computeDunnCluster({ groups: [[0, 2], [10, 12]], linkageMode: "centroid" });
assert.equal(cent.ok, true);
if (cent.ok) assert.ok(Math.abs(cent.dunnIndex - 5) < 1e-12);

const huge = computeDunnCluster({ groups: [[0, 2e200], [10e200, 12e200]], linkageMode: "single" });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.dunnIndex - 4) < 1e-9);

assert.equal(computeDunnCluster({ groups: [[1, 1], [5, 5]], linkageMode: "single" }).ok, false);
assert.equal(computeDunnCluster({ groups: [[1, 2], [5, 6]], linkageMode: "bad" as never }).ok, false);
assert.equal(parseDunnGroupsText("1, 2").ok, false);
console.log("ok   dunn-cluster-index tests passed");
