// Sweep 210 edge pins (UNRUN at filing; drain runs via test:sweep210).
// Hand-worked expectations; do not treat as executed evidence.
import assert from "node:assert/strict";
import { computeKelleyTrueScore, parseKelleyLineText } from "../../src/stats/column/kelley-true-score";
import { computeSubkoviakSingleAdmin } from "../../src/stats/column/subkoviak-single-admin";
import { computeTagStrandQc, parseStrictFinite as parseTag } from "../../src/lib/tag-seq-offtarget-qc-calc";
import { computeThreeCLoopFold } from "../../src/lib/three-c-qpcr-loop-qc-calc";
import { computeOneScoreQc } from "../../src/lib/one-seq-offtarget-qc-calc";
import { computeLordBinomialSem } from "../../src/stats/column/lord-binomial-sem";
import { computeTnzIndicationDose } from "../../src/lib/tinidazole-pk-dosing-calc";
import { computeAqSupply } from "../../src/lib/amodiaquine-pk-dosing-calc";
import { computeRosenbergFailsafeN } from "../../src/stats/column/rosemberg-failsafe-n";
import { computeMengDepCorr } from "../../src/stats/column/meng-dep-corr";
import { computeZouCorrDiffCi } from "../../src/stats/column/zou-corr-diff-ci";
import { computeTheilU } from "../../src/stats/column/theil-u-uncertainty";
import { computeRosenthalBesd } from "../../src/stats/column/rosenthal-besd-effect";
import { computeGdsOdnMix } from "../../src/lib/guide-seq-offtarget-qc-calc";
import { computePemRatioQc } from "../../src/lib/pem-seq-dsb-qc-calc";
import { computeFBetaScore } from "../../src/stats/column/f-beta-precision-recall";
import { computeVMeasure } from "../../src/stats/column/v-measure-cluster";
import { computeFowlkesMallows } from "../../src/stats/column/fowlkes-mallows-index";
import { computeTuckerCongruence } from "../../src/stats/column/tucker-congruence-phi";
import { computeSilhouetteCluster } from "../../src/stats/column/silhouette-cluster-score";
import { computeLivingstonK2 } from "../../src/stats/column/livingston-k2-rel";
import { computeJamesDemareeRwg } from "../../src/stats/column/james-demaree-rwg";
import { computeCohenFAnova } from "../../src/stats/column/cohen-f-anova-effect";
import { computeCutTagSpikeQc } from "../../src/lib/cut-tag-chromatin-qc-calc";
import { computeCaptureCDupQc } from "../../src/lib/capture-c-target-qc-calc";
import { computeIdlvClisQc } from "../../src/lib/idlv-capture-qc-calc";

// 1. Zero-valid computes.
const kel0 = computeKelleyTrueScore({ observedScore: 118, groupMean: 100, groupSd: 15, reliability: 0, confidenceLevel: "0.95" });
assert.ok(kel0.ok && kel0.regressedTrueScore === 100 && kel0.sem === 15 && kel0.see === 0, "Kelley r=0: That=mean SEM=SD SEE=0");
const sub0 = computeSubkoviakSingleAdmin({ scores: [10, 20, 15, 25], itemCount: 30, cutScore: 18, reliability: 0 });
assert.ok(sub0.ok && Math.abs(sub0.kappaS) < 1e-12, "Subkoviak r=0 -> kappa 0");
const tag0 = computeTagStrandQc({ plusStrandReads: 500, minusStrandReads: 500, forwardTagReads: 500, reverseTagReads: 500, maxDeviationPct: 0 });
assert.ok(tag0.ok && tag0.maxDeviationFrom50Pct === 0, "TAG maxDeviationPct=0 computes");
const c3 = computeThreeCLoopFold({ peakCrosslinkFreq: 0, flankingBaselineFreq: 0.01, unligatedControlFreq: 0.001 });
assert.ok(c3.ok && c3.foldOverFlank === 0 && c3.verdict.startsWith("WARN"), "3C peak=0 fold 0 WARN");

// 2. Fractional counts rejected (rates stay fractional).
assert.equal(computeOneScoreQc({ onTargetCleavedReads: 1000.5, topOffTargetCleavedReads: 5, totalCleavedOffTargetsAbove001: 1, maxTopOneScore: 0.01 }).ok, false);
assert.equal(computeFBetaScore({ tp: 10.5, fp: 2, fn: 3, tn: 40, beta: 0.5 }).ok, false);
assert.equal(computeLordBinomialSem({ rawScore: 38.5, itemCount: 50, confidenceLevel: "0.95" }).ok, false);
assert.equal(computeTheilU({ counts: [[1.5, 2], [3, 4]] }).ok, false);

// 3. Prototype-key enums rejected with named error.
assert.equal(computeKelleyTrueScore({ observedScore: 100, groupMean: 100, groupSd: 10, reliability: 0.8, confidenceLevel: "toString" as never }).ok, false);
assert.equal(computeTnzIndicationDose({ indication: "constructor" as never, patientGroup: "adult", tabletStrengthMg: 500 }).ok, false);
assert.equal(computeAqSupply({ patientCount: 10, band: "toString" as never, bufferPct: 10 }).ok, false);
assert.equal(computeRosenbergFailsafeN({ studies: [{ effect: 0.5, variance: 0.04 }, { effect: 0.4, variance: 0.05 }], alpha: "constructor" as never }).ok, false);

// 4. Absolute tolerances removed.
const meng = computeMengDepCorr({ rYx1: 0.5, rYx2: 0.5, rX1x2: 1 - 5e-13, n: 100, confidenceLevel: "0.95" });
assert.ok(meng.ok, "Meng det ~7.5e-13 > 0 computes");
const zou = computeZouCorrDiffCi({ design: "dependent-overlapping", r1: 0.5, r2: 0.5, n1: 100, r23: 1 - 5e-13, confidenceLevel: "0.95" });
assert.ok(zou.ok, "Zou det ~7.5e-13 > 0 computes");
const theil = computeTheilU({ counts: [[1e18, 0], [0, 1]] });
assert.ok(theil.ok && Math.abs(theil.uColGivenRow - 1) < 1e-9, "Theil [[1e18,0],[0,1]] U=1");
const besd = computeRosenthalBesd({ inputType: "pearson-r", value: 1e-13 });
assert.ok(besd.ok && besd.impliedNnt !== null && Math.abs((besd.impliedNnt as number) / 1e13 - 1) < 1e-9, "BESD r=1e-13 NNT=1e13");
const besdNeg = computeRosenthalBesd({ inputType: "pearson-r", value: -0.1 });
assert.ok(besdNeg.ok && besdNeg.tableData.rows.some((r) => (r[0] as string).includes("NNH")), "negative r labelled NNH");

// 5. Caps + PEM sanity.
assert.equal(computeGdsOdnMix({ nSamples: 10001, overage: 1.1 }).ok, false);
assert.equal(computeGdsOdnMix({ nSamples: 4, overage: 10.5 }).ok, false);
assert.equal(computeVMeasure({ counts: Array.from({ length: 51 }, () => [1, 1]), beta: 1 }).ok, false);
assert.equal(computeTuckerCongruence({ x: new Array(2001).fill(1), y: new Array(2001).fill(1) }).ok, false);
assert.equal(computeSilhouetteCluster({ groups: [new Array(2000).fill(1), [2]] }).ok, false);
const pem = computePemRatioQc({ editPct: 0.001, translocPct: 100 });
assert.ok(pem.ok && pem.status.startsWith("WARN"), "PEM transloc>edit warns");

// 6. Display: small results, eta2, fold, GUIDE mix sum, Fowlkes approx.
const spike = computeCutTagSpikeQc({ targetAlignedReads: 1000000, ecoliSpikeInReads: 1000000, scaleConstant: 10, duplicateReadsPct: 10 });
assert.ok(spike.ok && spike.tableData.rows.some((r) => r[1] === "1.000e-5"), "spike scale 1e-5 not 0.0000");
const one = computeOneScoreQc({ onTargetCleavedReads: 1000000, topOffTargetCleavedReads: 10, totalCleavedOffTargetsAbove001: 0, maxTopOneScore: 0.01 });
assert.ok(one.ok && one.tableData.rows[0][1] === "1.000e-5", "ONE-score 1e-5 not 0.0000");
const eta = computeCohenFAnova({ mode: "from-eta2", partialEtaSq: 0.99999, totalN: 100 });
assert.ok(eta.ok && eta.tableData.rows.some((r) => r[1] === "0.999990"), "eta2 0.99999 not 1.0000");
const fold = computeCaptureCDupQc({ pcrDupPct: 10, uninformativePct: 10, foldEnrichment: 0.4, minFoldEnrichment: 5 });
assert.ok(fold.ok && fold.tableData.rows[0][1] === "0.40x", "Capture-C 0.4x not 0x");
const mix = computeGdsOdnMix({ nSamples: 1, overage: 1.1 });
assert.ok(mix.ok);
if (mix.ok) {
  const shown = mix.tableData.rows.map((r) => Number(r[1]));
  assert.ok(Math.abs(shown[0] + shown[1] + shown[2] - shown[3]) < 1e-9, "GUIDE components sum to total");
}
const fm = computeFowlkesMallows({ counts: [[200000000, 0], [0, 200000000]] });
assert.ok(fm.ok && fm.tableData.rows.some((r) => (r[2] as string).includes("Approximate")), "Fowlkes pair counts labelled approximate beyond 2^53");

// 7. Hex tokens rejected.
assert.equal(parseTag("0x10"), null);
assert.equal(parseTag("0b101"), null);
assert.equal(parseKelleyLineText("0x10 100 15 0.88").ok, false);
assert.equal(parseTag("16"), 16);

// 8. Overflow: computable results, saturated auxiliaries.
const liv = computeLivingstonK2({ rxx: 0.8, varX: 16, meanX: 1e308, cutoffC: -1e308 });
assert.ok(liv.ok && liv.k2 === 1, "Livingston span overflow k2=1");
const james = computeJamesDemareeRwg({ itemVariances: [1e308, 1e308], scalePoints: 5 });
assert.ok(james.ok && james.rwgTruncated === 0, "James variances 1e308 truncated rWG=0");
const idlv = computeIdlvClisQc({ onTargetClisReads: 1e308, offTargetClisReads: 1e308, backgroundSingletons: 10, clisLociCount: 5, minSpecPct: 50 });
assert.ok(idlv.ok && Math.abs(idlv.onTargetSpecPct - 50) < 1e-9 && Number.isFinite(idlv.totalClisReads), "IDLV total saturates, pct exact");
console.log("ok   sweep210 edge tests passed (UNRUN at filing)");
