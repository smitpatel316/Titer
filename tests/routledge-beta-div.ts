import assert from "node:assert/strict";
import { computeRoutledgeBeta, parseRoutledgeText } from "../src/stats/column/routledge-beta-div";
assert.equal(parseRoutledgeText("10 15").ok, true);
const r = computeRoutledgeBeta({ totalSpeciesS: 10, overlapPairsR: 15 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.betaR - 1.5) < 1e-12);
assert.equal(computeRoutledgeBeta({ totalSpeciesS: 4, overlapPairsR: 10 }).ok, false);
console.log("ok   routledge-beta-div tests passed");
