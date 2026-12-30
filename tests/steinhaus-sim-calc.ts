import assert from "node:assert/strict";
import { computeSteinhausSim, parseSteinhausText } from "../src/stats/column/steinhaus-sim-calc";
assert.equal(parseSteinhausText("10 20 30\n10 20 30").ok, true);
const eq = computeSteinhausSim({ groupA: [10, 20, 30], groupB: [10, 20, 30] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.similarity - 1) < 1e-12);
const m = computeSteinhausSim({ groupA: [10, 30], groupB: [30, 10] });
assert.equal(m.ok, true); assert.ok(Math.abs(m.similarity - 0.5) < 1e-12);
assert.equal(computeSteinhausSim({ groupA: [0, 0], groupB: [0, 0] }).ok, false);
console.log("ok   steinhaus-sim-calc tests passed");
