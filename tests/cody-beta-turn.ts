import assert from "node:assert/strict";
import { computeCodyBeta, parseCodyText } from "../src/stats/column/cody-beta-turn";
assert.equal(parseCodyText("6 4").ok, true);
const r = computeCodyBeta({ gains: 6, losses: 4 });
assert.equal(r.ok, true); assert.equal(r.betaC, 5); assert.equal(r.totalTurnover, 10); assert.equal(r.netChange, 2);
assert.equal(parseCodyText("6 -1").ok, false);
console.log("ok   cody-beta-turn tests passed");
