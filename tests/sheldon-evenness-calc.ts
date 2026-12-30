import assert from "node:assert/strict";
import { computeSheldonEvenness, parseSheldonText } from "../src/stats/column/sheldon-evenness-calc";
assert.equal(parseSheldonText("10 10 10 10").ok, true);
const eq = computeSheldonEvenness({ abundances: [10, 10, 10, 10] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.sheldonE - 1) < 1e-12); assert.ok(Math.abs(eq.hillN1 - 4) < 1e-12); assert.ok(Math.abs(eq.hillN2 - 4) < 1e-12);
assert.equal(computeSheldonEvenness({ abundances: [0, 5] }).ok, false);
console.log("ok   sheldon-evenness-calc tests passed");
