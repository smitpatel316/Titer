import assert from "node:assert/strict";
import { computeTerryHoeffdingScores, parseTwoSampleNormalScoresText } from "../src/stats/column/terry-hoeffding-scores";

const p = parseTwoSampleNormalScoresText("10.2 11.4 12.1 13.0 13.8\n7.5 8.1 8.9 9.2 9.8");
assert.equal(p.ok, true);
const r = computeTerryHoeffdingScores(p);
assert.equal(r.ok, true);
assert.ok(r.zStat > 2.48 && r.zStat < 2.50, `expected positive separation z=${r.zStat}`);
assert.ok(r.pValue < 0.02, `expected p < 0.02, got ${r.pValue}`);
assert.ok(r.medianShift > 3);

// Tied-all and bad input fail loudly.
assert.equal(computeTerryHoeffdingScores({ groupA: [1, 1, 1], groupB: [1, 1, 1] }).ok, false);
assert.equal(parseTwoSampleNormalScoresText("1 2 3").ok, false);
assert.equal(parseTwoSampleNormalScoresText("1 2 NaN\n4 5 6").ok, false);
console.log("ok   terry-hoeffding-scores tests passed");
