import assert from "node:assert/strict";
import { computeRhampEditQc, computeRhampPcrMix, computeRhampUniformityQc } from "../src/lib/rhampseq-edit-qc-calc";

const m = computeRhampPcrMix({ sampleCount: 24, pcr1VolUl: 20, gdnaNgPerSample: 20, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalMasterMixUl - 528) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const e = computeRhampEditQc({ treatedEditedReads: 420, treatedTotalReads: 20000, controlEditedReads: 10, controlTotalReads: 20000, minNetEditPct: 0.5 });
assert.equal(e.ok, true);
if (e.ok) {
  assert.ok(Math.abs(e.netEditPct - 2.05) < 1e-12);
  assert.ok(Math.abs((e.signalToBgRatio as number) - 42) < 1e-12);
}

const u = computeRhampUniformityQc({ panelTargetCount: 100, targetsAbove02xMedian: 94, medianDepth: 15000, minUniformityPct: 90 });
assert.equal(u.ok, true);
if (u.ok) {
  assert.equal(u.uniformityPct, 94);
  assert.equal(u.dropoutTargets, 6);
}

assert.equal(computeRhampUniformityQc({ panelTargetCount: 100, targetsAbove02xMedian: 110, medianDepth: 1000, minUniformityPct: 90 }).ok, false);
assert.equal(computeRhampEditQc({ treatedEditedReads: 500, treatedTotalReads: 100, controlEditedReads: 0, controlTotalReads: 100, minNetEditPct: 1 }).ok, false);
console.log("ok   rhampseq-edit-qc-calc tests passed");
