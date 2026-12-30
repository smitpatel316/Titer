import assert from "node:assert/strict";
import { computeChiSquareDivergence, parseChiSqDivText } from "../src/stats/column/chi-square-divergence";
const p = parseChiSqDivText("10 20 30 40\n40 30 20 10");
assert.equal(p.ok, true);
const r = computeChiSquareDivergence(p);
assert.equal(r.ok && r.pearsonChi2 > 0 && r.triangularDelta > 0, true);
assert.equal(computeChiSquareDivergence({ distP: [0, 1], distQ: [1, 1] }).ok, false);
console.log("ok   chi-square-divergence tests passed");
