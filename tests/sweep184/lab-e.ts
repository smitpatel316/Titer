// Sweep 184 lane E pins — UNRUN in this lane (code-reading only).
import assert from "node:assert/strict";
import { computeDsfVanthoff, computeDsfMeltTm, parseDsfCurveText } from "../../src/lib/thermal-shift-dsf-calc";
import { computeVierordtMix } from "../../src/lib/spectro-beer-mix-calc";
import { computeKorsmeyerPeppas } from "../../src/lib/nanoparticle-encapsulation-calc";
import { computeSilacIncorporation, computeTrypsinDigest } from "../../src/lib/silac-tmt-proteomics-calc";
import { computeSecCalibration } from "../../src/lib/sec-mw-calibration-calc";
import { parseLaneText } from "../../src/lib/western-densitometry-calc";

// van't Hoff: R*Tm^2/k at 55C, k=1.5 is ~596 kJ/mol, not ~2385.
const vh = computeDsfVanthoff({ tmC: 55, slopeK: 1.5 });
assert.equal(vh.ok, true);
if (vh.ok) assert.ok(Math.abs(vh.deltaHKjMol - 596) < 5);
// Decreasing DSF curve: derivative Tm near the transition, not noise.
const dec = [45, 48, 51, 53, 55, 57, 59, 62, 65].map((t) => ({
  tempC: t, fluorescence: 600 - 500 / (1 + Math.exp((55 - t) / 1.5)),
}));
const decFit = computeDsfMeltTm({ points: dec });
assert.equal(decFit.ok, true);
if (decFit.ok) assert.ok(Math.abs(decFit.tmDerivativeC - 55) < 2.5);
assert.equal(parseDsfCurveText("Temp\tFluor\n50\t100\n52\t200\n54\t300\n56\t400\n58\t500\n60\t600").ok, true);

// Vierordt: negative absorbance / negative concentration refused.
assert.equal(computeVierordtMix({ a1: -0.1, a2: 0.2, eA1: 0.1, eB1: 0.02, eA2: 0.01, eB2: 0.08 }).ok, false);
assert.equal(computeVierordtMix({ a1: 0.01, a2: 0.5, eA1: 0.1, eB1: 0.02, eA2: 0.01, eB2: 0.08 }).ok, false);

// Korsmeyer-Peppas sphere thresholds: n=0.44 is anomalous, not Fickian.
const kp = computeKorsmeyerPeppas({
  points: [1, 2, 4, 8].map((t) => ({ timeH: t, fracReleased: 0.1 * Math.pow(t, 0.44) })),
});
assert.equal(kp.ok, true);
if (kp.ok) assert.match(kp.mechanism, /Anomalous/);

// SILAC: already past target => 0 additional doublings.
const s = computeSilacIncorporation({ heavyIntensity: 960, lightIntensity: 40 });
assert.equal(s.ok, true);
if (s.ok) assert.equal(s.doublingsForTarget, 0);
// Digest final-volume semantics + additions guard.
const d = computeTrypsinDigest({ proteinUg: 100, reactionVolUl: 100, enzymeRatioDenom: 50, enzymeStockUgUl: 0.5 });
assert.equal(d.ok, true);
if (d.ok) assert.equal(d.finalPeptideUgUl, 1);
assert.equal(computeTrypsinDigest({ proteinUg: 100, reactionVolUl: 10, enzymeRatioDenom: 2, enzymeStockUgUl: 0.1 }).ok, false);

// SEC: swapped Ve/MW (positive slope) and single-MW standards refused.
assert.equal(computeSecCalibration({
  voidVolMl: 8, totalVolMl: 24, unknownVeMl: 13,
  standards: [{ veMl: 9.5, mwKda: 13.7 }, { veMl: 13, mwKda: 158 }, { veMl: 17.5, mwKda: 669 }],
}).ok, false);
assert.equal(computeSecCalibration({
  voidVolMl: 8, totalVolMl: 24, unknownVeMl: 13,
  standards: [{ veMl: 9.5, mwKda: 100 }, { veMl: 13, mwKda: 100 }, { veMl: 17.5, mwKda: 100 }],
}).ok, false);

// Western: header row and tab-separated paste parse.
const lanes = parseLaneText("Lane\tTarget\tLoading\tControl\nCtrl\t1200\t1000\tcontrol\nTreat\t2400\t1050");
assert.equal(lanes.ok, true);
if (lanes.ok) assert.equal(lanes.lanes.length, 2);

console.log("sweep184 lab-e pins: ok");
