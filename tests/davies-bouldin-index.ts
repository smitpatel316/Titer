import assert from "node:assert/strict";
import { computeDaviesBouldin, parseDbGroupsText } from "../src/stats/column/davies-bouldin-index";

// 2 symmetric clusters: [0, 2] (mu=1, S_mad=1, S_rms=1), [10, 12] (mu=11, S=1), gap=10 -> R_12 = 2/10 = 0.2 -> DB = 0.2
const exact = computeDaviesBouldin({ groups: [[0, 2], [10, 12]], scatterMode: "mad" });
assert.equal(exact.ok, true);
if (exact.ok) {
  assert.ok(Math.abs(exact.dbIndex - 0.2) < 1e-12);
  assert.equal(exact.k, 2);
  assert.equal(exact.totalN, 4);
  assert.equal(exact.tableData.columns.length, 3);
}

const rms = computeDaviesBouldin({ groups: [[0, 2], [10, 12]], scatterMode: "rms" });
assert.equal(rms.ok, true);
if (rms.ok) assert.ok(Math.abs(rms.dbIndex - 0.2) < 1e-12);

// Scale-invariant huge values
const huge = computeDaviesBouldin({ groups: [[0, 2e200], [10e200, 12e200]], scatterMode: "mad" });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.dbIndex - 0.2) < 1e-9);

assert.equal(computeDaviesBouldin({ groups: [[1, 3], [2, 2]], scatterMode: "mad" }).ok, false);
assert.equal(computeDaviesBouldin({ groups: [[1, 2], [5, 6]], scatterMode: "bad" as never }).ok, false);
assert.equal(parseDbGroupsText("1, 2").ok, false);
console.log("ok   davies-bouldin-index tests passed");
