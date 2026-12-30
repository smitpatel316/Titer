import assert from "node:assert/strict";
import { computeDiceDistance, parseDiceDistText } from "../src/stats/column/dice-distance-calc";
assert.equal(parseDiceDistText("10 2 4").ok, true);
const r = computeDiceDistance({ sharedA: 10, uniqueB: 2, uniqueC: 4 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.diceDist - 6 / 26) < 1e-12); assert.ok(Math.abs(r.diceSim - 20 / 26) < 1e-12);
const eq = computeDiceDistance({ sharedA: 5, uniqueB: 0, uniqueC: 0 });
assert.equal(eq.ok, true); assert.equal(eq.diceDist, 0); assert.equal(eq.diceSim, 1);
assert.equal(computeDiceDistance({ sharedA: 0, uniqueB: 0, uniqueC: 0 }).ok, false);
console.log("ok   dice-distance-calc tests passed");
