import assert from "node:assert/strict";
import { computeWilliamsBeta, parseWilliamsText } from "../src/stats/column/williams-beta-turn";
assert.equal(parseWilliamsText("24 10 12 14").ok, true);
const r = computeWilliamsBeta({ gamma: 24, siteAlphas: [10, 12, 14] });
assert.equal(r.ok, true); assert.ok(Math.abs(r.betaMinus3 - (1 - 14 / 24)) < 1e-12);
assert.equal(r.betaGl, 12);
assert.equal(computeWilliamsBeta({ gamma: 5, siteAlphas: [10, 12] }).ok, false);
console.log("ok   williams-beta-turn tests passed");
