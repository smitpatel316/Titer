import assert from "node:assert/strict";
import { computeOrwinFailsafeN, parseOrwinText } from "../src/stats/column/orwin-failsafe-n";

// k=20, d0=0.60, dc=0.20, dfs=0 => N_fs = 20 * (0.40 / 0.20) = 40
const r = computeOrwinFailsafeN({ studyCount: 20, observedMeanEffect: 0.60, criterionEffect: 0.20, missingStudyEffect: 0 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.failsafeNExact - 40) < 1e-12);
  assert.equal(r.failsafeNCeil, 40);
  assert.ok(Math.abs(r.ratioToObservedK - 2) < 1e-12);
  assert.equal(r.tableData.columns.length, 3);
}

// Already below criterion => 0 missing studies needed
const low = computeOrwinFailsafeN({ studyCount: 10, observedMeanEffect: 0.15, criterionEffect: 0.20, missingStudyEffect: 0 });
assert.equal(low.ok, true);
if (low.ok) {
  assert.equal(low.alreadyAtOrBelowCriterion, true);
  assert.equal(low.failsafeNCeil, 0);
}

assert.equal(computeOrwinFailsafeN({ studyCount: 10, observedMeanEffect: 0.5, criterionEffect: 0, missingStudyEffect: 0 }).ok, false);
assert.equal(parseOrwinText("10 0.5").ok, false);
console.log("ok   orwin-failsafe-n tests passed");
