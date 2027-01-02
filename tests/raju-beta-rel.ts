import assert from "node:assert/strict";
import { computeRajuBeta, parseRajuNumbersText } from "../src/stats/column/raju-beta-rel";
assert.equal(parseRajuNumbersText("10 20 30").ok, true);
const r = computeRajuBeta({ subtestLengths: [10, 20, 30], subtestVariances: [2, 6, 10], varTotal: 40 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.rajuBeta - 0.9) < 1e-12);
assert.equal(computeRajuBeta({ subtestLengths: [10, 20], subtestVariances: [2], varTotal: 40 }).ok, false);
assert.equal(computeRajuBeta({ subtestLengths: [10, 20], subtestVariances: [2, 6], varTotal: 0 }).ok, false);
console.log("ok   raju-beta-rel tests passed");
