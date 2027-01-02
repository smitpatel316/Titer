import assert from "node:assert/strict";
import { computeIdlvClisQc, computeIdlvLampcrQc, computeIdlvTransduction } from "../src/lib/idlv-capture-qc-calc";

const t = computeIdlvTransduction({ cellCount: 2e5, targetMoi: 10, stockTiterTuPerMl: 5e7, reactionVolUl: 500, replicates: 3, overagePct: 10 });
assert.equal(t.ok, true);
if (t.ok) {
  assert.ok(Math.abs(t.vectorVolPerWellUl - 40) < 1e-12);
  assert.ok(Math.abs(t.totalVectorVolUl - 132) < 1e-12);
  assert.equal(t.tableData.columns.length, 3);
}

const c = computeIdlvClisQc({ onTargetClisReads: 18500, offTargetClisReads: 1500, backgroundSingletons: 2500, clisLociCount: 12, minSpecPct: 85 });
assert.equal(c.ok, true);
if (c.ok) {
  assert.ok(Math.abs(c.onTargetSpecPct - 92.5) < 1e-12);
  assert.ok(Math.abs(c.clisToBackgroundRatio - 8) < 1e-12);
  assert.equal(c.tableData.columns.length, 3);
}

const l = computeIdlvLampcrQc({ totalJunctionReads: 120000, mappedJunctionReads: 96000, uniqueShearSites: 24000, minComplexityPct: 15 });
assert.equal(l.ok, true);
if (l.ok) {
  assert.ok(Math.abs(l.shearComplexityPct - 25) < 1e-12);
  assert.ok(Math.abs(l.pcrDuplicationFold - 4) < 1e-12);
  assert.equal(l.tableData.columns.length, 3);
}

assert.equal(computeIdlvTransduction({ cellCount: 2e5, targetMoi: 1000, stockTiterTuPerMl: 1e6, reactionVolUl: 100, replicates: 1, overagePct: 0 }).ok, false);
assert.equal(computeIdlvClisQc({ onTargetClisReads: 0, offTargetClisReads: 0, backgroundSingletons: 100, clisLociCount: 1, minSpecPct: 80 }).ok, false);
assert.equal(computeIdlvLampcrQc({ totalJunctionReads: 100, mappedJunctionReads: 120, uniqueShearSites: 10, minComplexityPct: 10 }).ok, false);
console.log("ok   idlv-capture-qc-calc tests passed");
