import assert from "node:assert/strict";
import { computeRuzickaSim, parseRuzickaText } from "../src/stats/column/ruzicka-sim-calc";
assert.equal(parseRuzickaText("10 20 30\n10 20 30").ok, true);
const eq = computeRuzickaSim({ groupA: [10, 20, 30], groupB: [10, 20, 30] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.similarity - 1) < 1e-12);
const m = computeRuzickaSim({ groupA: [10, 30], groupB: [30, 10] });
assert.equal(m.ok, true); assert.ok(Math.abs(m.similarity - 1 / 3) < 1e-12);
assert.equal(computeRuzickaSim({ groupA: [0, 0], groupB: [0, 0] }).ok, false);
console.log("ok   ruzicka-sim-calc tests passed");
