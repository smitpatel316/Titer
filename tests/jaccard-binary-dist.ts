import assert from "node:assert/strict";
import { computeJaccardBinary, parseJaccardBinaryText } from "../src/stats/column/jaccard-binary-dist";
assert.equal(parseJaccardBinaryText("10 4 6").ok, true);
const r = computeJaccardBinary({ a: 10, b: 4, c: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.jaccardDist - 0.5) < 1e-12); assert.ok(Math.abs(r.jaccardSim - 0.5) < 1e-12);
assert.equal(computeJaccardBinary({ a: 0, b: 0, c: 0 }).ok, false);
console.log("ok   jaccard-binary-dist tests passed");
