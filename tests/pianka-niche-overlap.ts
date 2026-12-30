import assert from "node:assert/strict";
import { computePiankaOverlap, parsePiankaText } from "../src/stats/column/pianka-niche-overlap";
assert.equal(parsePiankaText("10 20 30\n10 20 30").ok, true);
const eq = computePiankaOverlap({ groupA: [10, 20, 30], groupB: [10, 20, 30] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.overlapOjk - 1) < 1e-12);
const d = computePiankaOverlap({ groupA: [10, 0], groupB: [0, 10] });
assert.equal(d.ok, true); assert.ok(Math.abs(d.overlapOjk) < 1e-12);
assert.equal(computePiankaOverlap({ groupA: [1, 2], groupB: [1, 2, 3] }).ok, false);
console.log("ok   pianka-niche-overlap tests passed");
