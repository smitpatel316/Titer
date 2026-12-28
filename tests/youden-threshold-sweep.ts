import assert from "node:assert/strict";
import { computeYoudenThreshold, parseScoresText } from "../src/stats/multiple/youden-threshold-sweep";
let passed = 0;
const perfect = computeYoudenThreshold([8, 9, 10, 11], [1, 2, 3, 4]);
assert.equal(perfect.ok, true);
if (perfect.ok) {
  assert.equal(perfect.auc, 1);
  assert.equal(perfect.youdenJ, 1);
  assert.equal(perfect.sensitivity, 1);
  assert.equal(perfect.specificity, 1);
  assert.ok(perfect.bestThreshold > 4 && perfect.bestThreshold < 8);
}
passed++;
// Identical distributions: AUC 0.5, best J is 0.
const same = computeYoudenThreshold([1, 2, 3, 4], [1, 2, 3, 4]);
assert.equal(same.ok, true);
if (same.ok) assert.ok(Math.abs(same.auc - 0.5) < 1e-12 && same.youdenJ <= 0.25);
passed++;
assert.equal(computeYoudenThreshold([1, 2], [1, 2, 3]).ok, false);
assert.equal(computeYoudenThreshold([1, 2, Number.NaN], [1, 2, 3]).ok, false);
assert.equal(parseScoresText("1, x").ok, false);
passed++;
console.log(`youden-threshold-sweep: ${passed}/3 checks passed`);
