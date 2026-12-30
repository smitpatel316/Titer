import assert from "node:assert/strict";
import { computeSchoenerOverlap, parseSchoenerText } from "../src/stats/column/schoener-niche-overlap";
assert.equal(parseSchoenerText("10 20 30\n10 20 30").ok, true);
const eq = computeSchoenerOverlap({ groupA: [10, 20, 30], groupB: [10, 20, 30] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.overlapD - 1) < 1e-12);
const d = computeSchoenerOverlap({ groupA: [10, 0], groupB: [0, 10] });
assert.equal(d.ok, true); assert.ok(Math.abs(d.overlapD) < 1e-12);
assert.equal(computeSchoenerOverlap({ groupA: [1, 2], groupB: [1, 2, 3] }).ok, false);
console.log("ok   schoener-niche-overlap tests passed");
