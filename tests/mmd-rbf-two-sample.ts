import assert from "node:assert/strict";
import { computeMmdRbfTwoSample, parseMmdRbfText } from "../src/stats/column/mmd-rbf-two-sample";
const p = parseMmdRbfText("1 2 3 4 5\n5 6 7 8 9");
assert.equal(p.ok, true);
const r = computeMmdRbfTwoSample(p);
assert.equal(r.ok && r.mmd > 0 && r.sigma > 0, true);
assert.equal(computeMmdRbfTwoSample({ groupA: [1, 1, 1], groupB: [1, 1, 1] }).ok, false);
console.log("ok   mmd-rbf-two-sample tests passed");
