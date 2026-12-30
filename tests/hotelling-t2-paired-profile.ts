import assert from "node:assert/strict";
import { computeHotellingT2PairedProfile, parseProfileMatrixText } from "../src/stats/multiple/hotelling-t2-paired-profile";

const p = parseProfileMatrixText("t1,t2,t3\n10,14,19\n12,15,21\n9,13,18\n11,16,22\n13,17,24\n10,15,20\n14,18,25");
assert.ok(p.ok);
const r = computeHotellingT2PairedProfile({ matrix: p.matrix });
assert.ok(r.ok && r.flatT2 > 20 && r.flatP < 0.01 && r.levelP < 0.001);
assert.ok(!parseProfileMatrixText("NaN,2\n3,4\n5,6\n7,8").ok);
console.log("1/1 hotelling-t2-paired-profile tests passed.");
