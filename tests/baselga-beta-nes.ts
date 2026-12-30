import assert from "node:assert/strict";
import { computeBaselgaBeta, parseBaselgaText } from "../src/stats/column/baselga-beta-nes";
assert.equal(parseBaselgaText("6 2 6").ok, true);
const r = computeBaselgaBeta({ aShared: 6, bUnique: 2, cUnique: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.betaSor - 0.4) < 1e-12); assert.ok(Math.abs(r.betaSim - 0.25) < 1e-12); assert.ok(Math.abs(r.betaNes - 0.15) < 1e-12);
assert.equal(computeBaselgaBeta({ aShared: 0, bUnique: 0, cUnique: 3 }).ok, false);
console.log("ok   baselga-beta-nes tests passed");
