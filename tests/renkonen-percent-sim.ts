import assert from "node:assert/strict";
import { computeRenkonenSim, parseRenkonenText } from "../src/stats/column/renkonen-percent-sim";
assert.equal(parseRenkonenText("10 20 30\n10 20 30").ok, true);
const eq = computeRenkonenSim({ groupA: [10, 20, 30], groupB: [10, 20, 30] });
assert.equal(eq.ok, true); assert.ok(Math.abs(eq.percentSim - 100) < 1e-12);
const m = computeRenkonenSim({ groupA: [75, 25], groupB: [25, 75] });
assert.equal(m.ok, true); assert.ok(Math.abs(m.percentSim - 50) < 1e-12);
assert.equal(computeRenkonenSim({ groupA: [1, 2], groupB: [1, 2, 3] }).ok, false);
console.log("ok   renkonen-percent-sim tests passed");
