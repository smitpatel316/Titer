import assert from "node:assert/strict";
import { computeChao1Richness, parseChao1CountsText } from "../src/stats/column/chao1-richness-estimator";
const p = parseChao1CountsText("1 1 1 1 2 2 5 12 28");
assert.equal(p.ok, true);
const r = computeChao1Richness(p);
assert.equal(r.ok, true);
assert.equal(r.sObs, 9);
assert.equal(r.singletons, 4);
assert.equal(r.doubletons, 2);
assert.equal(r.chao1, 11); // 9 + (4*3)/(2*(2+1)) = 11
assert.ok(r.completenessPct > 81 && r.completenessPct < 82);
assert.equal(parseChao1CountsText("0 0").ok, false);
assert.equal(parseChao1CountsText("1.5 2").ok, false);
console.log("ok   chao1-richness-estimator tests passed");
