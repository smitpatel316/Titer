import assert from "node:assert/strict";
import { computeCohenQCorrDiff, parseCohenQText } from "../src/stats/column/cohen-q-corr-diff";

const r = computeCohenQCorrDiff({ r1: 0.65, n1: 80, r2: 0.35, n2: 75, confidenceLevel: "0.95" });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.cohenQ - (Math.atanh(0.65) - Math.atanh(0.35))) < 1e-12);
  assert.ok(r.pValueTwoSided < 0.05);
  assert.equal(r.tableData.columns.length, 3);
}

// Identical correlations => q=0, Z=0, p=1
const eq = computeCohenQCorrDiff({ r1: 0.5, n1: 50, r2: 0.5, n2: 50, confidenceLevel: "0.95" });
assert.equal(eq.ok, true);
if (eq.ok) {
  assert.equal(eq.cohenQ, 0);
  assert.equal(eq.zStat, 0);
  assert.ok(Math.abs(eq.pValueTwoSided - 1) < 1e-6);
}

assert.equal(parseCohenQText("0.5 50").ok, false);
assert.equal(computeCohenQCorrDiff({ r1: 1, n1: 50, r2: 0.5, n2: 50, confidenceLevel: "0.95" }).ok, false);
assert.equal(computeCohenQCorrDiff({ r1: 0.5, n1: 3, r2: 0.5, n2: 50, confidenceLevel: "0.95" }).ok, false);
assert.equal(computeCohenQCorrDiff({ r1: 0.5, n1: 50, r2: 0.5, n2: 50, confidenceLevel: "0.80" as never }).ok, false);
console.log("ok   cohen-q-corr-diff tests passed");
