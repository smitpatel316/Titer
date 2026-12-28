/// <reference types="node" />
// Sweep-181 lane D pins (lab calculators adc..lipid + cycle-180 lane-D
// owed items). UNRUN by the lane (code-reading only); coordinator gate:
//   node --import tsx tests/sweep181/lane-d-lab.ts
import assert from "node:assert/strict";
import { computeBrothMicrodilution, computeFiciSynergy } from "../../src/lib/antimicrobial-mic-fic";
import { computeDdpcrConcentration } from "../../src/lib/ddpcr-poisson-calc";
import { parseHicPeaks, computeConjugationReaction, computeUvVisDar } from "../../src/lib/adc-dar-calculator";
import { parseVcdPoints } from "../../src/lib/fed-batch-bioreactor-calc";
import { parseNt50Rows, computeNt50Interpolation } from "../../src/lib/immunology-elisa-titer";
import { computeEditingOutcomes } from "../../src/lib/crispr-editing-calc";
import { computeCryoFreezeMix, computeLyoCake } from "../../src/lib/cryo-lyo-formulation";
import { analyzeBrunnerMunzel } from "../../src/stats/column/brunner-munzel-suite";
import { fitIsotonicPava } from "../../src/stats/xy/isotonic-pava-suite";
import { parseCompositionalTable, analyzeCompositionalClr } from "../../src/stats/multiple/compositional-clr-suite";
import { analyzeLandmarkHazard } from "../../src/stats/survival/landmark-hazard-suite";
import { analyzeBenfordAudit } from "../../src/stats/column/benford-digit-audit";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// Top well starts with a full final-well volume of 2x stock (half is
// transferred serially, half remains for 1:1 inoculum): 3 reps x 100 uL
// x 1.1 = 330. (Sweep 183 corrected the sweep-181 halving.)
check("broth 2x stock volume covers serial transfer + inoculum", () => {
  const r = computeBrothMicrodilution({ topConcUgMl: 64, steps: 8, replicates: 3 });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.totalStock2xVolUl - 330) < 1e-9);
  assert.equal(computeBrothMicrodilution({ topConcUgMl: 64, steps: 8, replicates: 2.5 }).ok, false);
});
check("combo MIC 0 is not synergy", () => {
  assert.equal(computeFiciSynergy({ micAAlone: 16, micACombo: 0, micBAlone: 8, micBCombo: 2 }).ok, false);
});
// Wilson CI at p=0 must have a positive upper bound (~3/n rule).
check("ddpcr zero positives CI upper > 0", () => {
  const r = computeDdpcrConcentration({ positiveDroplets: 0, totalDroplets: 20000 });
  assert.ok(r.ok);
  assert.equal(r.ciLowCopiesUl, 0);
  assert.ok(r.ciHighCopiesUl > 0.1 && r.ciHighCopiesUl < 0.5);
});
check("parsers do not swallow corrupt first row as header", () => {
  assert.equal(parseHicPeaks("0, bad\n2, 20\n4, 50").ok, false);
  assert.equal(parseHicPeaks("DAR, area\n0, 5\n2, 95").ok, true);
  assert.equal(parseVcdPoints("0, bad\n1, 2\n2, 4").ok, false);
  assert.equal(parseVcdPoints("day, VCD\n0, 1\n1, 2").ok, true);
  assert.equal(parseNt50Rows("20, bad\n40, 80\n80, 20").ok, false);
  assert.equal(parseHicPeaks("0, 5, 999\n2, 95").ok, false);
});
check("nt50 rejects >100% neutralization", () => {
  const r = computeNt50Interpolation([
    { dilution: 20, neutralizationPct: 120 },
    { dilution: 40, neutralizationPct: 80 },
    { dilution: 80, neutralizationPct: 20 },
  ]);
  assert.equal(r.ok, false);
});
check("crispr 0/0 hdr ratio is NaN, not infinity", () => {
  const r = computeEditingOutcomes({ indelPct: 0, hdrPct: 0 });
  assert.ok(r.ok);
  assert.ok(Number.isNaN(r.hdrToIndelRatio));
});
check("cryo/lyo percentage bounds", () => {
  assert.equal(computeCryoFreezeMix({ cellSuspensionMl: 10, targetFinalDmsoPct: 60, stockDmsoPct: 200 }).ok, false);
  assert.equal(computeCryoFreezeMix({ cellSuspensionMl: 10, targetFinalDmsoPct: 50, stockDmsoPct: 100 }).ok, true);
  assert.equal(computeLyoCake({ fillVolMl: 2, totalSolidsPctWv: 150, vialInnerDiamMm: 16, targetReconConcMgMl: 50 }).ok, false);
});
check("adc eps signs and conjugation volume", () => {
  assert.equal(computeUvVisDar({ a280: 1, aDrug: 1, epsMab280: -210000, epsMabDrug: 0, epsDrug280: 14000, epsDrugDrug: 36000 }).ok, false);
  assert.equal(computeConjugationReaction({ mabMassMg: 150, payloadEquiv: 6, payloadStockMm: 1, reactionVolMl: 1 }).ok, false);
});
// Cycle-180 owed: complete separation exact p floor 2/C(6,3) = 0.1.
check("brunner-munzel separation exact p floor", () => {
  const r = analyzeBrunnerMunzel({ groupX: [1, 2, 3], groupY: [10, 11, 12] });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.pValue - 0.1) < 1e-12);
});
check("isotonic constant y R2 undefined, pMono 1", () => {
  const r = fitIsotonicPava({
    points: [{ x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }],
    direction: "increasing",
    nPerm: 100,
  });
  assert.ok(r.ok);
  assert.ok(Number.isNaN(r.r2Iso));
  assert.equal(r.pMono, 1);
});
check("compositional header mismatch errors; huge parts close safely", () => {
  assert.equal(parseCompositionalTable("A, B\n1, 2, 3\n4, 5, 6").ok, false);
  const r = analyzeCompositionalClr({ matrix: [[1e308, 1e308, 0], [1, 2, 3]] });
  assert.ok(r.ok);
});
check("landmark time 0 allowed; NA CI upper > 0 with no events by t2", () => {
  const r = analyzeLandmarkHazard({
    obs: [
      { time: 0, event: 0 }, { time: 5, event: 0 }, { time: 6, event: 0 },
      { time: 10, event: 1 }, { time: 12, event: 0 },
    ],
    landmarkT1: 1,
    targetT2: 6,
  });
  assert.ok(r.ok);
  assert.equal(r.nelsonAalenT2, 0);
  assert.ok(r.naCiHigh > 0);
});
check("benford signed z and subnormal leading digit", () => {
  const vals = Array.from({ length: 30 }, () => 5e-324);
  const r = analyzeBenfordAudit({ values: vals });
  assert.ok(r.ok);
  assert.equal(r.digits[4].count, 30); // leading digit 5
  assert.ok(r.digits[0].zStat < 0); // digit 1 under-represented
});
console.log(`${passed} checks passed`);
