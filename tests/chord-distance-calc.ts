import assert from "node:assert/strict";
import { computeChordDistance, parseChordText } from "../src/stats/column/chord-distance-calc";
assert.equal(parseChordText("10 20 30\n10 20 30").ok, true);
const eq = computeChordDistance({ groupA: [10, 20, 30], groupB: [10, 20, 30] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.chordDist) < 1e-12);
const o = computeChordDistance({ groupA: [1, 0], groupB: [0, 1] });
assert.equal(o.ok, true); assert.ok(Math.abs(o.chordDist - Math.SQRT2) < 1e-12);
assert.equal(computeChordDistance({ groupA: [0, 0], groupB: [1, 2] }).ok, false);
console.log("ok   chord-distance-calc tests passed");
