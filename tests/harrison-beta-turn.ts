import assert from "node:assert/strict";
import { computeHarrisonBeta, parseHarrisonText } from "../src/stats/column/harrison-beta-turn";
assert.equal(parseHarrisonText("24 10 12 14").ok, true);
const r = computeHarrisonBeta({ gamma: 24, siteAlphas: [10, 12, 14] });
assert.equal(r.ok, true); assert.ok(Math.abs(r.betaH - 0.5) < 1e-12);
assert.ok(Math.abs(r.betaMinus1 - (24 / 14 - 1) / 2) < 1e-12);
assert.equal(computeHarrisonBeta({ gamma: 5, siteAlphas: [10, 12] }).ok, false);
console.log("ok   harrison-beta-turn tests passed");
