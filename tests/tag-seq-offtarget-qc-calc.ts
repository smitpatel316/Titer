import assert from "node:assert/strict";
import { computeTagNucleofection, computeTagSpecQc, computeTagStrandQc } from "../src/lib/tag-seq-offtarget-qc-calc";

const n = computeTagNucleofection({ cas9Pmol: 20, sgrnaToCas9Ratio: 1.5, dsodnPmol: 10, replicates: 3, overagePct: 10 });
assert.equal(n.ok, true);
if (n.ok) {
  assert.equal(n.sgrnaPerRxnPmol, 30);
  assert.ok(Math.abs(n.totalCas9Pmol - 66) < 1e-12);
  assert.equal(n.tableData.columns.length, 3);
}

const s = computeTagSpecQc({ onTargetReads: 42000, offTargetReads: 3000, offTargetSites: 6, minSpecPct: 90 });
assert.equal(s.ok, true);
if (s.ok) {
  assert.ok(Math.abs(s.specificityIndexPct - (42000 / 45000) * 100) < 1e-12);
  assert.equal(s.meanReadsPerOffTarget, 500);
  assert.equal(s.tableData.columns.length, 3);
}

const b = computeTagStrandQc({ plusStrandReads: 22000, minusStrandReads: 23000, forwardTagReads: 21500, reverseTagReads: 23500, maxDeviationPct: 15 });
assert.equal(b.ok, true);
if (b.ok) {
  assert.ok(b.verdict.startsWith("PASS"));
  assert.equal(b.tableData.columns.length, 3);
}

assert.equal(computeTagSpecQc({ onTargetReads: 100, offTargetReads: 50, offTargetSites: 0, minSpecPct: 80 }).ok, false);
assert.equal(computeTagStrandQc({ plusStrandReads: 0, minusStrandReads: 0, forwardTagReads: 10, reverseTagReads: 10, maxDeviationPct: 10 }).ok, false);
console.log("ok   tag-seq-offtarget-qc-calc tests passed");
