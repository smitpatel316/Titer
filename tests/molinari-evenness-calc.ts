import assert from "node:assert/strict";
import { computeMolinariEvenness, parseMolinariText } from "../src/stats/column/molinari-evenness-calc";
assert.equal(parseMolinariText("10 10 10 10").ok, true);
const eq = computeMolinariEvenness({ abundances: [10, 10, 10, 10] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.g21 - 1) < 1e-12);
const un = computeMolinariEvenness({ abundances: [1, 2, 10] });
assert.equal(un.ok, true); assert.ok(un.g21 > 0 && un.g21 < 1);
assert.equal(computeMolinariEvenness({ abundances: [0, 5] }).ok, false);
console.log("ok   molinari-evenness-calc tests passed");
