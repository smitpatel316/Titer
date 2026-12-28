import assert from "node:assert/strict";
import { computeMantelProcrustesRv, parsePairedBlocksText } from "../src/stats/multiple/mantel-procrustes-rv";

const p = parsePairedBlocksText("1,2\n2,4\n3,6\n4,8\n5,10\n---\n2,1\n4,2\n6,3\n8,4\n10,5");
assert.ok(p.ok);
const r = computeMantelProcrustesRv({ x: p.x, y: p.y });
assert.ok(r.ok);
assert.ok(r.rv > 0.999 && r.rv2 > 0.999);
assert.ok(r.pValue < 0.05);
assert.ok(!parsePairedBlocksText("NaN,2\n2,4\n3,6\n4,8\n---\n1,2\n2,4\n3,6\n4,8").ok);
assert.ok(!parsePairedBlocksText("1,2\n2,4\n3,6\n4,8\n---\n1,2\n2,4\n3,6\n4,8\n5,10").ok);
console.log("1/1 mantel-procrustes-rv tests passed.");