import assert from "node:assert/strict";
import { computeMengDepCorr, parseMengDepCorrText } from "../src/stats/column/meng-dep-corr";

const r = computeMengDepCorr({ rYx1: 0.68, rYx2: 0.48, rX1x2: 0.55, n: 100, confidenceLevel: "0.95" });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(r.corrMatrixDet > 0);
  assert.ok(r.zStat > 2.5);
  assert.ok(r.pValueTwoSided < 0.02);
  assert.equal(r.tableData.columns.length, 3);
}

// Reject non-positive-definite triplet (e.g. r1=0.9, r2=0.9, r12=-0.9 -> det < 0)
assert.equal(computeMengDepCorr({ rYx1: 0.9, rYx2: 0.9, rX1x2: -0.9, n: 100, confidenceLevel: "0.95" }).ok, false);
assert.equal(parseMengDepCorrText("0.5 0.4").ok, false);
assert.equal(computeMengDepCorr({ rYx1: 0.5, rYx2: 0.4, rX1x2: 0.3, n: 3, confidenceLevel: "0.95" }).ok, false);
console.log("ok   meng-dep-corr tests passed");
