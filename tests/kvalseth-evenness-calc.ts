import assert from "node:assert/strict";
import { computeKvalsethEvenness, parseKvalsethText } from "../src/stats/column/kvalseth-evenness-calc";
assert.equal(parseKvalsethText("10 10 10 10").ok, true);
const eq = computeKvalsethEvenness({ abundances: [10, 10, 10, 10] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.eK - 1) < 1e-12);
const un = computeKvalsethEvenness({ abundances: [10, 30] });
assert.equal(un.ok, true); assert.ok(Math.abs(un.hillN2 - 1.6) < 1e-12); assert.ok(Math.abs(un.eK - 0.6) < 1e-12);
assert.equal(computeKvalsethEvenness({ abundances: [0, 5] }).ok, false);
console.log("ok   kvalseth-evenness-calc tests passed");
