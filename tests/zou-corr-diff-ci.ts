import assert from "node:assert/strict";
import { computeZouCorrDiffCi } from "../src/stats/column/zou-corr-diff-ci";

const ind = computeZouCorrDiffCi({ design: "independent", r1: 0.68, r2: 0.42, n1: 90, n2: 85, confidenceLevel: "0.95" });
assert.equal(ind.ok, true);
if (ind.ok) {
  assert.ok(ind.ciLow > 0 && ind.ciHigh > ind.diff);
  assert.equal(ind.excludesZero, true);
  assert.equal(ind.tableData.columns.length, 3);
}

// Positive r23 tightens the dependent CI compared to independent of same size
const dep = computeZouCorrDiffCi({ design: "dependent-overlapping", r1: 0.68, r2: 0.42, n1: 90, r23: 0.60, confidenceLevel: "0.95" });
const indSame = computeZouCorrDiffCi({ design: "independent", r1: 0.68, r2: 0.42, n1: 90, n2: 90, confidenceLevel: "0.95" });
assert.equal(dep.ok, true);
assert.equal(indSame.ok, true);
if (dep.ok && indSame.ok) {
  assert.ok(dep.asympCorr > 0);
  assert.ok((dep.ciHigh - dep.ciLow) < (indSame.ciHigh - indSame.ciLow));
}

// Non-PD triplet rejected
assert.equal(computeZouCorrDiffCi({ design: "dependent-overlapping", r1: 0.9, r2: 0.9, n1: 50, r23: -0.9, confidenceLevel: "0.95" }).ok, false);
assert.equal(computeZouCorrDiffCi({ design: "bad" as never, r1: 0.5, r2: 0.4, n1: 50, n2: 50, confidenceLevel: "0.95" }).ok, false);
console.log("ok   zou-corr-diff-ci tests passed");
