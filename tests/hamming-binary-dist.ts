import assert from "node:assert/strict";
import { computeHammingBinary, parseHammingBinaryText } from "../src/stats/column/hamming-binary-dist";
assert.equal(parseHammingBinaryText("16 2 2 20").ok, true);
const r = computeHammingBinary({ a: 16, b: 2, c: 2, d: 20 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.hammingDist - 0.1) < 1e-12); assert.equal(r.mismatches, 4);
assert.equal(computeHammingBinary({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   hamming-binary-dist tests passed");
