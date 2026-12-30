import assert from "node:assert/strict";
import { computeGowerDist, parseGowerText } from "../src/stats/column/gowers-distance-calc";
assert.equal(parseGowerText("10 20 30\n12 24 25\n20 40 50").ok, true);
const r = computeGowerDist({ groupA: [10, 20, 30], groupB: [12, 24, 25], ranges: [20, 40, 50] });
assert.equal(r.ok, true); assert.ok(Math.abs(r.gowerDist - 0.1) < 1e-12);
assert.equal(computeGowerDist({ groupA: [0], groupB: [10], ranges: [5] }).ok, false);
assert.equal(computeGowerDist({ groupA: [0], groupB: [1], ranges: [0] }).ok, false);
console.log("ok   gowers-distance-calc tests passed");
