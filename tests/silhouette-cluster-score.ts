import assert from "node:assert/strict";
import { computeSilhouetteCluster, parseSilhouetteGroupsText } from "../src/stats/column/silhouette-cluster-score";

// 2 identical-pair clusters at 0 and 10 -> a(i) = 0, b(i) = 10 -> s(i) = 1
const ideal = computeSilhouetteCluster({ groups: [[0, 0], [10, 10]] });
assert.equal(ideal.ok, true);
if (ideal.ok) {
  assert.ok(Math.abs(ideal.meanSilhouette - 1) < 1e-12);
  assert.equal(ideal.negativeCount, 0);
  assert.equal(ideal.tableData.columns.length, 3);
}

// Misplaced point yields negative silhouette
const mis = computeSilhouetteCluster({ groups: [[0, 0.1, 10], [10, 10.1, 10.2]] });
assert.equal(mis.ok, true);
if (mis.ok) assert.ok(mis.negativeCount >= 1);

// Overflow-safe extreme scale
const huge = computeSilhouetteCluster({ groups: [[0, 1e200], [1e201, 1.1e201]] });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(huge.meanSilhouette > 0.8);

assert.equal(computeSilhouetteCluster({ groups: [[1], [2]] }).ok, false);
assert.equal(parseSilhouetteGroupsText("1, 2").ok, false);
console.log("ok   silhouette-cluster-score tests passed");
