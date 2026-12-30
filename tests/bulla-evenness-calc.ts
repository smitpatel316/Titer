import assert from "node:assert/strict";
import { computeBullaEvenness, parseBullaText } from "../src/stats/column/bulla-evenness-calc";
assert.equal(parseBullaText("10 10 10 10").ok, true);
const eq = computeBullaEvenness({ abundances: [10, 10, 10, 10] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.overlapO - 1) < 1e-12); assert.ok(Math.abs(eq.evennessE - 1) < 1e-12);
const un = computeBullaEvenness({ abundances: [90, 10] });
assert.equal(un.ok, true); assert.ok(Math.abs(un.overlapO - 0.6) < 1e-12); assert.ok(Math.abs(un.evennessE - 0.2) < 1e-12);
assert.equal(computeBullaEvenness({ abundances: [0, 10] }).ok, false);
console.log("ok   bulla-evenness-calc tests passed");
