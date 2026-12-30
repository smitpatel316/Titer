import assert from "node:assert/strict";
import { computeClsiC28PartitionHarris, parseHarrisBoydGroupsText } from "../src/stats/column/clsi-c28-partition-harris";

const p = parseHarrisBoydGroupsText("10.0 10.2 9.8 10.1 9.9\n15.0 15.3 14.8 15.2 14.9");
assert.ok(p.ok);
const r = computeClsiC28PartitionHarris(p);
assert.ok(r.ok && r.recommendPartition && r.zStat > r.zStar);
const same = computeClsiC28PartitionHarris({
  x: [10, 11, 12, 9, 10],
  y: [10.1, 10.9, 12.1, 9.1, 10.0],
});
assert.ok(same.ok && !same.recommendPartition);
assert.ok(!parseHarrisBoydGroupsText("1 2 3 4\n5 6 7 8").ok);
console.log("1/1 clsi-c28-partition-harris tests passed.");
