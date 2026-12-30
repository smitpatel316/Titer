import assert from "node:assert/strict";
import { computeLennonBetaSim, parseLennonText } from "../src/stats/column/lennon-beta-sim";
assert.equal(parseLennonText("6 2 4").ok, true);
const r = computeLennonBetaSim({ aShared: 6, bUnique: 2, cUnique: 4 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.betaSim - 0.25) < 1e-12);
assert.equal(computeLennonBetaSim({ aShared: 0, bUnique: 0, cUnique: 3 }).ok, false);
console.log("ok   lennon-beta-sim tests passed");
