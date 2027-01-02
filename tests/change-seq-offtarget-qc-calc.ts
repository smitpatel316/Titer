import assert from "node:assert/strict";
import { computeChgCircleMix, computeChgCleavageQc, computeChgJunctionQc } from "../src/lib/change-seq-offtarget-qc-calc";

const m = computeChgCircleMix({ gdnaNgPerRxn: 1000, tn5UlPerRxn: 5, ligaseMixUlPerRxn: 50, replicates: 4, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalGdnaNg - 4400) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const c = computeChgCleavageQc({ onTargetReads: 85000, offTargetReads: 15000, detectedOffTargetSites: 30, minSpecPct: 70 });
assert.equal(c.ok, true);
if (c.ok) {
  assert.ok(Math.abs(c.specificityPct - 85) < 1e-12);
  assert.equal(c.meanReadsPerOffTarget, 500);
  assert.equal(c.tableData.columns.length, 3);
}

const j = computeChgJunctionQc({ totalReads: 200000, alignedCleavageReads: 150000, uniqueCleavageReads: 75000, minAlignedPct: 60 });
assert.equal(j.ok, true);
if (j.ok) {
  assert.ok(Math.abs(j.alignedPct - 75) < 1e-12);
  assert.ok(Math.abs(j.duplicationFold - 2) < 1e-12);
  assert.equal(j.tableData.columns.length, 3);
}

assert.equal(computeChgCleavageQc({ onTargetReads: 100, offTargetReads: 10, detectedOffTargetSites: 0, minSpecPct: 50 }).ok, false);
assert.equal(computeChgJunctionQc({ totalReads: 100, alignedCleavageReads: 50, uniqueCleavageReads: 60, minAlignedPct: 40 }).ok, false);
console.log("ok   change-seq-offtarget-qc-calc tests passed");
