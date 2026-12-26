// Optimal ROC Cutoff Selector & Paired DeLong (1988) Two-Curve AUC Comparison (Roadmap S2-22).
// Reuses computeRocCurve from ./roc-curve.ts so curve points never diverge from Titer's ROC analysis.
import { normalCdf, normalQuantile } from "../distributions";
import { computeRocCurve, type RocPair } from "./roc-curve";

export type CutoffCriterion =
  | "youden"
  | "closest-top-left"
  | "target-sensitivity"
  | "target-specificity";

export interface RocCutoffMetrics {
  threshold: number;
  sensitivity: number;
  specificity: number;
  youden: number;
  distanceTopLeft: number;
  ppv: number | null;
  npv: number | null;
  lrPlus: number | null;
  lrMinus: number | null;
  accuracy: number;
  f1: number | null;
}

export interface RocCutoffAnalysis {
  auc: number;
  se: number;
  ciLow: number;
  ciHigh: number;
  nPositive: number;
  nNegative: number;
  prevalence: number;
  criterion: CutoffCriterion;
  /** For target criteria: whether any candidate met the target.
   *  Null for youden / closest-top-left. */
  targetMet: boolean | null;
  selected: RocCutoffMetrics;
  youdenBest: RocCutoffMetrics;
  closestTopLeftBest: RocCutoffMetrics;
  candidates: RocCutoffMetrics[];
}

export interface PairedDeLongResult {
  nPositive: number;
  nNegative: number;
  aucA: number;
  seA: number;
  aucB: number;
  seB: number;
  deltaAuc: number;
  seDelta: number;
  ciLow: number;
  ciHigh: number;
  z: number;
  pValue: number;
  significant: boolean;
  alpha: number;
}

function metricsAt(
  threshold: number,
  sensitivity: number,
  specificity: number,
  prevalence: number,
): RocCutoffMetrics {
  const fpr = 1 - specificity;
  const fnr = 1 - sensitivity;
  const tpRate = prevalence * sensitivity;
  const fpRate = (1 - prevalence) * fpr;
  const tnRate = (1 - prevalence) * specificity;
  const fnRate = prevalence * fnr;
  const ppvDen = tpRate + fpRate;
  const npvDen = tnRate + fnRate;
  const ppv = ppvDen > 0 ? tpRate / ppvDen : null;
  const npv = npvDen > 0 ? tnRate / npvDen : null;
  const lrPlus = fpr > 0 ? sensitivity / fpr : null;
  const lrMinus = specificity > 0 ? fnr / specificity : null;
  const accuracy = tpRate + tnRate;
  const f1Den = 2 * tpRate + fpRate + fnRate;
  const f1 = f1Den > 0 ? (2 * tpRate) / f1Den : null;
  return {
    threshold,
    sensitivity,
    specificity,
    youden: sensitivity + specificity - 1,
    distanceTopLeft: Math.hypot(fnr, fpr),
    ppv,
    npv,
    lrPlus,
    lrMinus,
    accuracy,
    f1,
  };
}

export function analyzeRocCutoffs(
  pairs: readonly RocPair[],
  positive: string,
  opts?: {
    criterion?: CutoffCriterion;
    targetValue?: number;
    prevalence?: number;
  },
): RocCutoffAnalysis | { error: string } {
  const finitePairs = pairs.filter((p) => Number.isFinite(p.score));
  const distinctLabels = [...new Set(finitePairs.map((p) => p.label))];
  if (distinctLabels.length > 2) {
    return {
      error: `ROC truth labels must be exactly two classes (positive "${positive}" and one negative class); found ${distinctLabels.map((l) => `"${l}"`).join(", ")}.`,
    };
  }
  const posCount = finitePairs.filter((p) => p.label === positive).length;
  const negCount = finitePairs.filter((p) => p.label !== positive).length;
  if (posCount === 0 || negCount === 0) {
    return { error: "Both positive and negative classes require at least 1 finite score." };
  }
  const prevalence = opts?.prevalence ?? posCount / (posCount + negCount);
  if (!(prevalence > 0 && prevalence < 1)) {
    return { error: "Prevalence must be strictly between 0 and 1." };
  }
  const criterion = opts?.criterion ?? "youden";
  const target = opts?.targetValue ?? 0.9;
  if (
    (criterion === "target-sensitivity" || criterion === "target-specificity") &&
    !(Number.isFinite(target) && target >= 0 && target <= 1)
  ) {
    return { error: "Target sensitivity/specificity must lie between 0 and 1." };
  }

  const roc = computeRocCurve([...pairs], positive);
  const thresholdPts = roc.points.filter(
    (p): p is typeof p & { threshold: number } =>
      typeof p.threshold === "number" && Number.isFinite(p.threshold),
  );
  if (thresholdPts.length === 0) {
    return { error: "No finite candidate thresholds found." };
  }

  const candidates = thresholdPts.map((p) =>
    metricsAt(p.threshold, p.sensitivity, p.specificity, prevalence),
  );

  let youdenBest = candidates[0]!;
  let closestTopLeftBest = candidates[0]!;
  for (const c of candidates) {
    if (c.youden > youdenBest.youden + 1e-12) youdenBest = c;
    if (c.distanceTopLeft < closestTopLeftBest.distanceTopLeft - 1e-12) {
      closestTopLeftBest = c;
    }
  }

  let selected = youdenBest;
  let targetMet: boolean | null = null;
  if (criterion === "closest-top-left") {
    selected = closestTopLeftBest;
  } else if (criterion === "target-sensitivity") {
    const meeting = candidates.filter((c) => c.sensitivity >= target - 1e-12);
    targetMet = meeting.length > 0;
    selected = meeting.length > 0
      ? meeting.reduce((best, c) => (c.specificity > best.specificity ? c : best))
      : candidates.reduce((best, c) => (c.sensitivity > best.sensitivity ? c : best));
  } else if (criterion === "target-specificity") {
    const meeting = candidates.filter((c) => c.specificity >= target - 1e-12);
    targetMet = meeting.length > 0;
    selected = meeting.length > 0
      ? meeting.reduce((best, c) => (c.sensitivity > best.sensitivity ? c : best))
      : candidates.reduce((best, c) => (c.specificity > best.specificity ? c : best));
  }

  return {
    auc: roc.auc,
    se: roc.se,
    ciLow: roc.ciLow,
    ciHigh: roc.ciHigh,
    nPositive: roc.nPositive,
    nNegative: roc.nNegative,
    prevalence,
    criterion,
    targetMet,
    selected,
    youdenBest,
    closestTopLeftBest,
    candidates,
  };
}

function lowerBound(sorted: readonly number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(sorted: readonly number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function sampleCov(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  if (n < 2) return 0;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (a[i]! - ma) * (b[i]! - mb);
  return sum / (n - 1);
}

function placementValues(pos: readonly number[], neg: readonly number[]) {
  const m = pos.length;
  const n = neg.length;
  const posSorted = [...pos].sort((a, b) => a - b);
  const negSorted = [...neg].sort((a, b) => a - b);
  const v10 = pos.map(
    (p) => (lowerBound(negSorted, p) + 0.5 * (upperBound(negSorted, p) - lowerBound(negSorted, p))) / n,
  );
  const v01 = neg.map(
    (q) => (m - upperBound(posSorted, q) + 0.5 * (upperBound(posSorted, q) - lowerBound(posSorted, q))) / m,
  );
  const auc = v10.reduce((s, v) => s + v, 0) / m;
  return { auc, v10, v01 };
}

/** Exact paired DeLong (1988) test comparing two ROC curves evaluated on the same subjects. */
export function comparePairedRocCurves(
  labels: readonly string[],
  scoresA: readonly number[],
  scoresB: readonly number[],
  positive: string,
  alpha = 0.05,
): PairedDeLongResult | { error: string } {
  if (labels.length !== scoresA.length || labels.length !== scoresB.length) {
    return { error: "Labels, scoresA, and scoresB must all have equal length." };
  }
  const distinctLabels = [
    ...new Set(
      labels.filter(
        (_, i) => Number.isFinite(scoresA[i]!) && Number.isFinite(scoresB[i]!),
      ),
    ),
  ];
  if (distinctLabels.length > 2) {
    return {
      error: `ROC truth labels must be exactly two classes (positive "${positive}" and one negative class); found ${distinctLabels.map((l) => `"${l}"`).join(", ")}.`,
    };
  }
  const posA: number[] = [];
  const negA: number[] = [];
  const posB: number[] = [];
  const negB: number[] = [];
  for (let i = 0; i < labels.length; i++) {
    const a = scoresA[i]!;
    const b = scoresB[i]!;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (labels[i] === positive) {
      posA.push(a);
      posB.push(b);
    } else {
      negA.push(a);
      negB.push(b);
    }
  }
  const m = posA.length;
  const n = negA.length;
  if (m < 2 || n < 2) {
    return { error: "Paired DeLong test requires at least 2 positive and 2 negative subjects." };
  }

  const pA = placementValues(posA, negA);
  const pB = placementValues(posB, negB);
  const s10AA = sampleCov(pA.v10, pA.v10);
  const s01AA = sampleCov(pA.v01, pA.v01);
  const s10BB = sampleCov(pB.v10, pB.v10);
  const s01BB = sampleCov(pB.v01, pB.v01);
  const s10AB = sampleCov(pA.v10, pB.v10);
  const s01AB = sampleCov(pA.v01, pB.v01);

  const varA = s10AA / m + s01AA / n;
  const varB = s10BB / m + s01BB / n;
  const covAB = s10AB / m + s01AB / n;
  const varDelta = Math.max(0, varA + varB - 2 * covAB);
  const seDelta = Math.sqrt(varDelta);
  const deltaAuc = pA.auc - pB.auc;
  const zCrit = normalQuantile(1 - alpha / 2);
  const ciLow = deltaAuc - zCrit * seDelta;
  const ciHigh = deltaAuc + zCrit * seDelta;
  // SE(delta) = 0 with delta != 0 is a certain difference: z is
  // +/-Infinity (p = 0), never 0.00 next to p < 0.0001 (sweep 176 A9).
  const z =
    seDelta > 0 ? deltaAuc / seDelta : deltaAuc === 0 ? 0 : Math.sign(deltaAuc) * Infinity;
  const pValue = seDelta > 0 ? 2 * (1 - normalCdf(Math.abs(z))) : deltaAuc === 0 ? 1 : 0;

  return {
    nPositive: m,
    nNegative: n,
    aucA: pA.auc,
    seA: Math.sqrt(Math.max(0, varA)),
    aucB: pB.auc,
    seB: Math.sqrt(Math.max(0, varB)),
    deltaAuc,
    seDelta,
    ciLow,
    ciHigh,
    z,
    pValue,
    significant: pValue < alpha,
    alpha,
  };
}
