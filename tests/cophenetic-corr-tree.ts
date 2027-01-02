import assert from "node:assert/strict";
import { computeCopheneticCorr, parseCopheneticPairsText } from "../src/stats/column/cophenetic-corr-tree";

const exact = computeCopheneticCorr({ originalDistances: [0.2, 0.5, 0.9, 1.2], copheneticDistances: [0.2, 0.5, 0.9, 1.2] });
assert.equal(exact.ok, true);
if (exact.ok) {
  assert.ok(Math.abs(exact.copheneticR - 1) < 1e-12);
  assert.ok(Math.abs(exact.rmse) < 1e-12);
  assert.equal(exact.pairCount, 4);
  assert.equal(exact.tableData.columns.length, 3);
}

const huge = computeCopheneticCorr({ originalDistances: [1e200, 2e200, 4e200], copheneticDistances: [1e200, 2e200, 4e200] });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.copheneticR - 1) < 1e-12);

assert.equal(computeCopheneticCorr({ originalDistances: [1, 1, 1], copheneticDistances: [1, 2, 3] }).ok, false);
assert.equal(parseCopheneticPairsText("1, 2\n3, 4").ok, false);
console.log("ok   cophenetic-corr-tree tests passed");
