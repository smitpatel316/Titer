/// <reference types="node" />
// UNRUN pins for fix/sweep-210-stats (bug-sweep cycle 210, stats lane).
// Hand-worked expected values; NOT executed by the fix lane (API-only,
// no clone). Drain: chain into test:sweep210 and run before merge.
//   node --import tsx tests/sweep210/stats.ts
import assert from "node:assert/strict";
import { computeOrwinFailsafeN } from "../../src/stats/column/orwin-failsafe-n";
import { computeRhampEditQc } from "../../src/lib/rhampseq-edit-qc-calc";
import { computeScottPi } from "../../src/stats/column/scott-pi-binary";
import { computeFaithBinary } from "../../src/stats/column/faith-binary-sim";
import { computeDennisAssoc } from "../../src/stats/column/dennis-assoc-index";
import { computeFossumAssoc } from "../../src/stats/column/fossum-assoc-index";
import { computeEyraudAssoc } from "../../src/stats/column/eyraud-assoc-index";
import { computeKuderRichardson20 } from "../../src/stats/column/kuder-richardson-kr20";
import { computeKuderRichardson21 } from "../../src/stats/column/kuder-richardson-kr21";
import { computeKristofThreePart } from "../../src/stats/column/kristof-three-part-rel";
import { computeGilmerFeldt } from "../../src/stats/column/gilmer-feldt-rel";
import { computeMosierComposite } from "../../src/stats/column/mosier-composite-rel";
import { computeRajuBeta } from "../../src/stats/column/raju-beta-rel";
import { computeAngoffSplit } from "../../src/stats/column/angoff-split-rel";
import { computeHerfindahlHhi } from "../../src/stats/column/herfindahl-hhi-conc";
import { computeBrownHauensteinAwg } from "../../src/stats/column/brown-hauenstein-awg";
import { computeCongerMultiKappa } from "../../src/stats/column/conger-multi-kappa";
import { computeCalinskiHarabasz } from "../../src/stats/column/calinski-harabasz-idx";
import { computeVMeasure } from "../../src/stats/column/v-measure-cluster";
import { computeGamLdQc, computeGamNpPlan } from "../../src/lib/gam-3d-cryosection-qc-calc";
import { computeMicroCContactQc } from "../../src/lib/micro-c-chromatin-qc-calc";
import { computeChiaPetPetQc } from "../../src/lib/chia-pet-loop-qc-calc";
import { computePlacCisQc } from "../../src/lib/plac-seq-loop-qc-calc";
import { computeCaptureCOnTarget, computeCaptureCDupQc } from "../../src/lib/capture-c-target-qc-calc";
import { computeDaviesBouldin } from "../../src/stats/column/davies-bouldin-index";
import { computeDunnCluster } from "../../src/stats/column/dunn-cluster-index";
import { computeSilhouetteCluster } from "../../src/stats/column/silhouette-cluster-score";
import { computeMinkowskiLp } from "../../src/stats/column/minkowski-lp-dist";
import { computeClarkEvans } from "../../src/stats/column/clark-evans-nn-index";
import { computeFowlkesMallows } from "../../src/stats/column/fowlkes-mallows-index";
import { computeRosenbergFailsafeN } from "../../src/stats/column/rosemberg-failsafe-n";
import { computeTverskySim } from "../../src/stats/column/tversky-binary-sim";
import { computeGowerLegendre } from "../../src/stats/column/gower-legendre-sim";
import { computeBrennanPhiDependability } from "../../src/stats/column/brennan-phi-dependability";
import { computeCohenFAnova } from "../../src/stats/column/cohen-f-anova-effect";
import { computeCohenWChiEffect } from "../../src/stats/column/cohen-w-chi-effect";
import { computeGoodmanKruskalTau } from "../../src/stats/column/goodman-kruskal-tau-nom";
import { computeThreeCDigestQc } from "../../src/lib/three-c-qpcr-loop-qc-calc";
import { computeFBetaScore } from "../../src/stats/column/f-beta-precision-recall";

const near = (a: number, b: number, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} !~= ${b}`);

// 1 Orwin: impossible criterion errors; already-past is 0; tiny N ceils to 1.
assert.equal(computeOrwinFailsafeN({ studyCount: 10, observedMeanEffect: 0.55, criterionEffect: 0.2, missingStudyEffect: 0.3 }).ok, false);
{
  const r = computeOrwinFailsafeN({ studyCount: 10, observedMeanEffect: 0.15, criterionEffect: 0.2, missingStudyEffect: 0 });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.failsafeNCeil, 0);
  const tiny = computeOrwinFailsafeN({ studyCount: 1, observedMeanEffect: 1e-13, criterionEffect: 0, missingStudyEffect: -1 });
  assert.equal(tiny.ok, true);
  if (tiny.ok) { near(tiny.failsafeNExact, 1e-13, 1e-6); assert.equal(tiny.failsafeNCeil, 1); }
}

// 2 rhAmpSeq zero background -> null ratio (not 1e6, not 1 for 0/0).
{
  const r = computeRhampEditQc({ treatedEditedReads: 100, treatedTotalReads: 10000, controlEditedReads: 0, controlTotalReads: 10000, minNetEditPct: 0.5 });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.signalToBgRatio, null);
  const z = computeRhampEditQc({ treatedEditedReads: 0, treatedTotalReads: 10000, controlEditedReads: 0, controlTotalReads: 10000, minNetEditPct: 0 });
  assert.equal(z.ok, true);
  if (z.ok) assert.equal(z.signalToBgRatio, null);
}

// 3 Scott pi determinant form.
{
  const r = computeScottPi({ a: 1, b: 0, c: 0, d: 1e17 });
  assert.equal(r.ok, true);
  if (r.ok) near(r.scottPi, 1, 1e-12);
  const pin = computeScottPi({ a: 18, b: 2, c: 2, d: 18 });
  assert.equal(pin.ok, true);
  if (pin.ok) near(pin.scottPi, 0.8, 1e-12);
}

// 4 Overflow stats.
{
  const f = computeFaithBinary({ a: 1e308, b: 1e308, c: 0, d: 0 });
  assert.equal(f.ok, true);
  if (f.ok) near(f.faithSim, 0.5, 1e-12);
  const d = computeDennisAssoc({ a: 1e200, b: 0, c: 0, d: 1e200 });
  assert.equal(d.ok, true);
  if (d.ok) near(d.dennisD, 1e100 / Math.SQRT2, 1e-12);
  const fo = computeFossumAssoc({ a: 1e308, b: 1e308, c: 0, d: 0 });
  assert.equal(fo.ok, true);
  if (fo.ok) near(fo.fossumF, 1e308, 1e-9);
  const e = computeEyraudAssoc({ a: 1, b: 0, c: 0, d: 1e200 });
  assert.equal(e.ok, true);
  if (e.ok) near(e.eyraudE, 1e200, 1e-9);
}

// 5 Reliability inconsistent inputs error; Kristof/Angoff overflow computes.
assert.equal(computeKuderRichardson20({ itemProbs: [0, 0], totalVariance: 1 }).ok, false);
assert.equal(computeKuderRichardson20({ itemProbs: Array(10).fill(0.5), totalVariance: 100 }).ok, false);
assert.equal(computeKuderRichardson21({ kItems: 10, meanScore: 0, totalVariance: 10 }).ok, false);
assert.equal(computeKristofThreePart({ c12: 4, c13: 4, c23: 4, varTotal: 10 }).ok, false);
{
  const r = computeKristofThreePart({ c12: 1e-10, c13: 1e-10, c23: 1e-320, varTotal: 1e300 });
  assert.equal(r.ok, true);
  if (r.ok) near(r.kristofRel, 1, 1e-9);
}
assert.equal(computeGilmerFeldt({ covMatrix: [[1, 10, 10], [10, 1, 10], [10, 10, 1]] }).ok, false);
assert.equal(computeMosierComposite({ weights: [10, 10], variances: [100, 100], reliabilities: [0, 0], compositeVariance: 1 }).ok, false);
assert.equal(computeMosierComposite({ weights: [0, 0], variances: [100, 100], reliabilities: [0, 0], compositeVariance: 1 }).ok, false);
assert.equal(computeRajuBeta({ subtestLengths: [10, 10], subtestVariances: [0, 0], varTotal: 10 }).ok, false);
assert.equal(computeAngoffSplit({ var1: 1, var2: 1, cov12: -0.99 }).ok, false);
{
  const r = computeAngoffSplit({ var1: 1e308, var2: 1e308, cov12: 1e308 });
  assert.equal(r.ok, true);
  if (r.ok) { near(r.angoffRel, 1, 1e-12); assert.equal(r.varTotal, null); }
}

// 6 HHI normalized over non-zero entities.
{
  const r = computeHerfindahlHhi({ values: [1, 1, 0] });
  assert.equal(r.ok, true);
  if (r.ok) near(r.normalizedHStar, 0, 1e-12);
  const mono = computeHerfindahlHhi({ values: [100, 0, 0] });
  assert.equal(mono.ok, true);
  if (mono.ok) near(mono.normalizedHStar, 1, 1e-12);
}

// 7 Brown-Hauenstein unanimous endpoint + huge span.
{
  const r = computeBrownHauensteinAwg({ ratings: [5, 5, 5], scaleMin: 1, scaleMax: 5 });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.awg, 1);
  const huge = computeBrownHauensteinAwg({ ratings: [0, 5e199, 1e200], scaleMin: 0, scaleMax: 1e200 });
  assert.equal(huge.ok, true);
  if (huge.ok) { near(huge.awg, -1 / 3, 1e-12); assert.equal(huge.observedVariance, null); }
}

// 8 Conger R=2 equals Cohen kappa 0.4 (exact-result preservation).
{
  const r = computeCongerMultiKappa({
    ratings: [["A", "A"], ["A", "A"], ["A", "A"], ["A", "A"], ["A", "B"], ["B", "A"], ["B", "A"], ["B", "B"], ["B", "B"], ["B", "B"]],
  });
  assert.equal(r.ok, true);
  if (r.ok) near(r.kappaConger, 0.4, 1e-12);
}

// 9 CH scaled SS null; V totalN null; GAM Frechet / coSeg=0 / slice clamp.
{
  const r = computeCalinskiHarabasz({ groups: [[0, 2e200], [1e201, 1.2e201]] });
  assert.equal(r.ok, true);
  if (r.ok) { near(r.chIndex, 50, 1e-9); assert.equal(r.ssBetween, null); assert.equal(r.ssWithin, null); }
  const v = computeVMeasure({ counts: [[1e308, 0], [0, 1e308]], beta: 1 });
  assert.equal(v.ok, true);
  if (v.ok) { assert.equal(v.totalN, null); near(v.vMeasure, 1, 1e-12); }
}
assert.equal(computeGamLdQc({ coSegFreq: 0.1, locusAFreq: 0.9, locusBFreq: 0.9 }).ok, false);
{
  const r = computeGamLdQc({ coSegFreq: 0, locusAFreq: 0.1, locusBFreq: 0.1 });
  assert.equal(r.ok, true);
  if (r.ok) { near(r.rawD, -0.01, 1e-12); near(r.dPrime, -1, 1e-12); }
  const plan = computeGamNpPlan({ npCount: 480, sliceThicknessNm: 1000, nuclearDiameterUm: 1.1, readsPerNpThousands: 500 });
  assert.equal(plan.ok, true);
  if (plan.ok) { assert.equal(plan.sliceVolumeFracPct, 100); assert.equal(plan.sliceFractionClamped, true); }
}

// 10 QC overflow / subset guards.
{
  const r = computeMicroCContactQc({ cisLongReads: 1e308, cisShortReads: 1e308, transReads: 1e308, minCisLongPct: 30 });
  assert.equal(r.ok, true);
  if (r.ok) { near(r.cisTotalPct, 200 / 3, 1e-12); near(r.cisToTransRatio, 2, 1e-12); }
}
assert.equal(computeChiaPetPetQc({ linkerValidPets: 1.79e308, selfLigationPets: 1e308, intraLongPetsGt8kb: 1e308, interChromPets: 1e308 }).ok, false);
assert.equal(computePlacCisQc({ validPairsTotal: 1.79e308, cisLongGt10kb: 1e308, transPairs: 1e308, anchorFripPct: 25 }).ok, false);
{
  const r = computeCaptureCOnTarget({ mappedPairsTotal: 1.79e308, onTargetCapturePairs: 1e308, cisReporterPairs: 9.5e307, transReporterPairs: 9.5e307, viewpointCount: 1 });
  assert.equal(r.ok, true);
  if (r.ok) { near(r.cisFractionPct, 50, 1e-12); assert.equal(r.reportersPerViewpoint, null); }
  const dup = computeCaptureCDupQc({ pcrDupPct: 38, uninformativePct: 15, foldEnrichment: 0, minFoldEnrichment: 1000 });
  assert.equal(dup.ok, true);
  if (dup.ok) assert.ok(dup.verdict.startsWith("WARN"));
}
assert.equal(computeCaptureCOnTarget({ mappedPairsTotal: 100, onTargetCapturePairs: 50, cisReporterPairs: 10, transReporterPairs: 5, viewpointCount: 2001 }).ok, false);

// 11 Cluster opposite extremes + silhouette degenerate + DB tiny gap.
{
  const groups = [[-1.7e308, -1.6e308], [1.6e308, 1.7e308]];
  const ch = computeCalinskiHarabasz({ groups });
  assert.equal(ch.ok, true);
  if (ch.ok) near(ch.chIndex, 2178, 1e-9);
  const db = computeDaviesBouldin({ groups, scatterMode: "mad" });
  assert.equal(db.ok, true);
  if (db.ok) { near(db.dbIndex, 0.1 / 3.3, 1e-9); assert.equal(db.minCentroidGap, null); }
  const dunn = computeDunnCluster({ groups, linkageMode: "single" });
  assert.equal(dunn.ok, true);
  if (dunn.ok) { near(dunn.dunnIndex, 32, 1e-9); assert.equal(dunn.minInterClusterSep, null); }
  const sil = computeSilhouetteCluster({ groups });
  assert.equal(sil.ok, true);
  if (sil.ok) near(sil.meanSilhouette, 0.96969, 1e-4);
  const tinyGap = computeDaviesBouldin({ groups: [[-1, 1], [-1 + 2e-15, 1 + 2e-15]], scatterMode: "mad" });
  assert.equal(tinyGap.ok, true);
  if (tinyGap.ok) assert.ok(tinyGap.dbIndex > 5e14, `DB ${tinyGap.dbIndex}`);
}
assert.equal(computeSilhouetteCluster({ groups: [[1], [2], [3]] }).ok, false);
assert.equal(computeSilhouetteCluster({ groups: [[5, 5], [5, 5]] }).ok, false);

// 12 Companion overflow.
{
  const m = computeMinkowskiLp({ x: [0, 0], y: [1.7e308, 1.7e308], p: 100 });
  assert.equal(m.ok, true);
  if (m.ok) {
    near(m.minkowskiDist as number, 1.7e308 * Math.pow(2, 0.01), 1e-12);
    assert.equal(m.manhattanL1, null);
    assert.equal(m.euclideanL2, null);
    near(m.chebyshevLinf as number, 1.7e308, 1e-12);
  }
  const ce = computeClarkEvans({ meanObservedDist: 2.5e-161, pointCount: 4, studyArea: 1e-320, perimeter: 0 });
  assert.equal(ce.ok, true);
  if (ce.ok) { near(ce.clarkEvansR, 1, 2e-5); near(ce.zScore, 0, 1e-4); near(ce.twoSidedP, 1, 1e-4); assert.equal(ce.density, null); }
  const fm = computeFowlkesMallows({ counts: [[5e159, 0], [0, 5e159]] });
  assert.equal(fm.ok, true);
  if (fm.ok) {
    near(fm.fowlkesMallows, 1, 1e-12); near(fm.randIndex, 1, 1e-12); near(fm.adjustedRandIndex, 1, 1e-12);
    assert.equal(fm.tpPairs, null);
  }
  const ros = computeRosenbergFailsafeN({
    studies: [{ effect: 1e308, variance: 1e308 }, { effect: 1e308, variance: 1e308 }],
    alpha: "0.05",
  });
  assert.equal(ros.ok, true);
  if (ros.ok) {
    near(ros.weightedMean, 1e308, 1e-12);
    assert.ok(ros.failsafeNPlusExact === null || ros.failsafeNPlusExact > 1e300);
    assert.equal(ros.exceedsBenchmark, true);
  }
  // Benchmark equality: exact ~19.56 -> ceil 20 = 5k+10 (k=2), not exceeding.
  const eq = computeRosenbergFailsafeN({
    studies: [{ effect: 4.55, variance: 1 }, { effect: 4.55, variance: 1 }],
    alpha: "0.05",
  });
  assert.equal(eq.ok, true);
  if (eq.ok) { assert.equal(eq.failsafeNPlusCeil, 20); assert.equal(eq.exceedsBenchmark, false); }
  const tv = computeTverskySim({ a: 1, b: 1, c: 1, alpha: 1.7e308, beta: 1.7e308 });
  assert.equal(tv.ok, true);
  if (tv.ok) assert.ok(tv.tversky < 1e-300);
  const gl = computeGowerLegendre({ a: 0, b: 1, c: 1, d: 0, theta: 1.7e308 });
  assert.equal(gl.ok, true);
  if (gl.ok) assert.equal(gl.gowerLegendre, 0);
  const br = computeBrennanPhiDependability({ varPerson: 2.4, varItem: 0.8, varResidual: 3.6, dStudyItems: 10, cutOffset: 1e200 });
  assert.equal(br.ok, true);
  if (br.ok) assert.ok(br.phiLambda > 0.999999);
  const br2 = computeBrennanPhiDependability({ varPerson: 1, varItem: 1e308, varResidual: 1e308, dStudyItems: 2, cutOffset: 0 });
  assert.equal(br2.ok, true);
  if (br2.ok) near(br2.absoluteErrorVar, 1e308, 1e-12);
  const cf = computeCohenFAnova({ mode: "from-f-stat", fStat: 1e308, df1: 10, df2: 1e308, totalN: 100 });
  assert.equal(cf.ok, true);
  if (cf.ok) { near(cf.cohenFSquared as number, 10, 1e-9); near(cf.partialEtaSq, 10 / 11, 1e-9); }
  const cw = computeCohenWChiEffect({ p0: [1e-320, 0.9999999999999999], p1: [1, 0], sampleSizeN: 100 });
  assert.equal(cw.ok, true);
  if (cw.ok) { near(cw.cohenW, 1e160, 2e-5); assert.equal(cw.wSquared, null); assert.equal(cw.noncentralityLambda, null); }
}

// 13 Goodman-Kruskal degenerate, V tiny entropy, Three-C negative, F-beta TP=0.
{
  const gk = computeGoodmanKruskalTau({ counts: [[10, 10], [0, 0]] });
  assert.equal(gk.ok, true);
  if (gk.ok) {
    assert.equal(gk.tauColGivenRow, 0);
    assert.equal(gk.tauRowGivenCol, null);
    assert.equal(gk.margolinLightCol, 0);
    assert.equal(gk.margolinLightRow, null);
  }
  // Independent table with tiny class entropy (~8e-16): homogeneity ~0,
  // not forced to 1 by an absolute entropy threshold.
  const v = computeVMeasure({ counts: [[5e16, 5e16], [1, 1]], beta: 1 });
  assert.equal(v.ok, true);
  if (v.ok) assert.ok(v.homogeneity < 0.01, `homogeneity ${v.homogeneity}`);
  const tc = computeThreeCDigestQc({ ctCutSiteDigested: 22, ctCutSiteUndigested: 24, ctControlDigested: 23, ctControlUndigested: 23 });
  assert.equal(tc.ok, true);
  if (tc.ok) { near(tc.digestionEfficiencyPct, -300, 1e-12); assert.ok(tc.verdict.startsWith("FAIL")); }
  const fb = computeFBetaScore({ tp: 0, fp: 5, fn: 0, tn: 10, beta: 1 });
  assert.equal(fb.ok, true);
  if (fb.ok) { assert.equal(fb.fBeta, 0); assert.equal(fb.precision, 0); assert.equal(fb.recall, null); }
}

console.log("ok   sweep210 stats pins passed (UNRUN by fix lane; drain must execute)");
