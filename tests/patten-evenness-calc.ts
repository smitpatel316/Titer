import assert from "node:assert/strict";
import { computePattenEvenness, parsePattenText } from "../src/stats/column/patten-evenness-calc";
assert.equal(parsePattenText("10 10 10 10").ok, true);
const eq = computePattenEvenness({ counts: [10, 10, 10, 10] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.redundancyR) < 1e-12); assert.ok(Math.abs(eq.evenness - 1) < 1e-12);
const sk = computePattenEvenness({ counts: [1, 1, 1, 97] });
assert.equal(sk.ok, true); assert.ok(Math.abs(sk.redundancyR - 1) < 1e-12);
assert.equal(computePattenEvenness({ counts: [1, 1, 1] }).ok, false);
console.log("ok   patten-evenness-calc tests passed");
