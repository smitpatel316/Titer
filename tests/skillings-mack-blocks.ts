import assert from "node:assert/strict";
import { computeSkillingsMack, parseIncompleteBlocksText } from "../src/stats/grouped/skillings-mack-blocks";

const p = parseIncompleteBlocksText("5.1,6.2,7.4,NA\n4.8,6.0,NA,8.1\n5.5,NA,7.1,8.4\n5.0,6.4,7.0,8.0");
assert.ok(p.ok && p.blocks.length === 4 && p.blocks[0][3] === null);
const r = computeSkillingsMack({ blocks: [[5.1,6.2,7.4,null],[4.8,6.0,null,8.1],[5.5,null,7.1,8.4],[5.0,6.4,7.0,8.0],[5.3,6.1,7.6,null],[4.9,null,7.2,8.2]] });
assert.ok(r.ok && r.df === 3 && r.statistic > 10 && r.pValue < 0.01);
assert.ok(r.ok && r.adjustedRankSums[0] < 0 && r.adjustedRankSums[3] > 0);
const flat = computeSkillingsMack({ blocks: [[1,2,3],[3,2,1],[1,3,2],[2,1,3]] });
assert.ok(flat.ok && flat.pValue > 0.5);
assert.ok(!parseIncompleteBlocksText("1,2,NA\n3,4").ok);
console.log("1/1 skillings-mack-blocks tests passed.");
