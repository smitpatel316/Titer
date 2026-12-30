import assert from "node:assert/strict";
import { computeAlataloEvenness, parseAlataloText } from "../src/stats/column/alatalo-evenness-calc";
assert.equal(parseAlataloText("10 10 10 10").ok, true);
const eq = computeAlataloEvenness({ abundances: [10, 10, 10, 10] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.f21 - 1) < 1e-12);
const un = computeAlataloEvenness({ abundances: [1, 2, 10] });
assert.equal(un.ok, true); assert.ok(un.f21 > 0 && un.f21 < 1);
assert.equal(computeAlataloEvenness({ abundances: [0, 5] }).ok, false);
console.log("ok   alatalo-evenness-calc tests passed");
