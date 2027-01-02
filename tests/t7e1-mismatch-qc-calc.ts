import assert from "node:assert/strict";
import { computeT7e1DigestMix, computeT7e1IndelCalc, computeT7e1WtQc } from "../src/lib/t7e1-mismatch-qc-calc";

// a=6400, b=2200, c=1400 => f_cut = 0.36 => indel = 100*(1 - sqrt(0.64)) = 20%
const ind = computeT7e1IndelCalc({ uncutBandIntensity: 6400, cutBand1Intensity: 2200, cutBand2Intensity: 1400 });
assert.equal(ind.ok, true);
if (ind.ok) {
  assert.ok(Math.abs(ind.fractionCleaved - 0.36) < 1e-12);
  assert.ok(Math.abs(ind.estimatedIndelPct - 20) < 1e-12);
  assert.equal(ind.tableData.columns.length, 3);
}

const m = computeT7e1DigestMix({ sampleCount: 12, ampliconNgPerRxn: 200, rxnVolUl: 20, t7e1UnitsPerRxn: 5, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) assert.ok(Math.abs(m.totalT7e1Units - 66) < 1e-12);

const w = computeT7e1WtQc({ wtBackgroundCleavedPct: 1.5, ampliconBp: 600, cutPosBp: 220 });
assert.equal(w.ok, true);
if (w.ok) {
  assert.equal(w.fragmentSizeDiffBp, 160);
  assert.ok(w.verdict.startsWith("PASS"));
}

assert.equal(computeT7e1IndelCalc({ uncutBandIntensity: 0, cutBand1Intensity: 0, cutBand2Intensity: 0 }).ok, false);
assert.equal(computeT7e1WtQc({ wtBackgroundCleavedPct: 1, ampliconBp: 500, cutPosBp: 495 }).ok, false);
console.log("ok   t7e1-mismatch-qc-calc tests passed");
