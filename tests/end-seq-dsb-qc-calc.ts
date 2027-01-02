import assert from "node:assert/strict";
import { computeEndPlugMix, computeEndResectionQc, computeEndStrandQc } from "../src/lib/end-seq-dsb-qc-calc";

const m = computeEndPlugMix({ plugCount: 6, cellsPerPlugMillions: 10, plugVolUl: 100, bluntingRxnUl: 150, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.equal(m.totalCellsMillions, 60);
  assert.ok(Math.abs(m.totalBluntingMixUl - 990) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const r = computeEndResectionQc({ dsbPeakReads: 45000, backgroundReads: 1500, medianResectionBp: 1200, minFoldEnrichment: 10 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.equal(r.foldEnrichment, 30);
  assert.ok(r.verdict.startsWith("PASS"));
}

const s = computeEndStrandQc({ leftEndMinusReads: 22000, rightEndPlusReads: 23000, maxAsymmetryPct: 15 });
assert.equal(s.ok, true);
if (s.ok) assert.ok(s.verdict.startsWith("PASS"));

assert.equal(computeEndResectionQc({ dsbPeakReads: 100, backgroundReads: 0, medianResectionBp: 100, minFoldEnrichment: 5 }).ok, false);
assert.equal(computeEndStrandQc({ leftEndMinusReads: 0, rightEndPlusReads: 0, maxAsymmetryPct: 15 }).ok, false);
console.log("ok   end-seq-dsb-qc-calc tests passed");
