import assert from "node:assert/strict";
import { computeWhittakerBeta, parseWhittakerText } from "../src/stats/column/whittaker-beta-div";
assert.equal(parseWhittakerText("24 10 12 14").ok, true);
const r = computeWhittakerBeta({ gamma: 24, siteAlphas: [10, 12, 14] });
assert.equal(r.ok, true); assert.ok(Math.abs(r.meanAlpha - 12) < 1e-12); assert.ok(Math.abs(r.betaW - 1) < 1e-12);
assert.equal(computeWhittakerBeta({ gamma: 5, siteAlphas: [10, 12] }).ok, false);
console.log("ok   whittaker-beta-div tests passed");
