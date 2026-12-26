// Pure clinical diagnostic 2×2 test accuracy & Bayes post-test probability engine (Roadmap S2-9).
import { normalQuantile } from "../distributions";

export interface DiagnosticCounts {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export interface ProportionCi {
  /** Null when the proportion is undefined (zero denominator, sweep 176 A5). */
  value: number | null;
  ciLow: number | null;
  ciHigh: number | null;
}

export interface RatioCi {
  value: number | null;
  ciLow: number | null;
  ciHigh: number | null;
}

export interface DiagnosticAccuracyResult {
  counts: DiagnosticCounts;
  total: number;
  studyPrevalence: number;
  sensitivity: ProportionCi;
  specificity: ProportionCi;
  ppv: ProportionCi;
  npv: ProportionCi;
  accuracy: ProportionCi;
  lrPositive: RatioCi;
  lrNegative: RatioCi;
  dor: RatioCi;
  youdenJ: number;
  f1Score: number;
  adjustedPrevalence: number;
  /** Null when undefined (0/0: e.g. sensitivity 0 with specificity 1). */
  adjustedPpv: number | null;
  adjustedNpv: number | null;
}

function wilsonCi(k: number, n: number, z: number): ProportionCi {
  if (n <= 0) return { value: null, ciLow: null, ciHigh: null };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    value: p,
    ciLow: Math.max(0, center - half),
    ciHigh: Math.min(1, center + half),
  };
}

function logRatioCi(value: number | null, seLog: number | null, z: number): RatioCi {
  if (value === null || value <= 0 || !Number.isFinite(value)) {
    return { value: value !== null && Number.isFinite(value) ? value : null, ciLow: null, ciHigh: null };
  }
  if (seLog === null || !Number.isFinite(seLog)) {
    return { value, ciLow: null, ciHigh: null };
  }
  return {
    value,
    ciLow: Math.exp(Math.log(value) - z * seLog),
    ciHigh: Math.exp(Math.log(value) + z * seLog),
  };
}

export function computeDiagnosticAccuracy(
  counts: DiagnosticCounts,
  opts?: { alpha?: number; prevalence?: number },
): DiagnosticAccuracyResult | { error: string } {
  const { tp, fp, fn, tn } = counts;
  const vals = [tp, fp, fn, tn];
  if (vals.some((v) => !Number.isInteger(v) || v < 0)) {
    return { error: "All 2×2 counts (TP, FP, FN, TN) must be non-negative integers." };
  }
  const diseased = tp + fn;
  const healthy = fp + tn;
  if (diseased === 0 || healthy === 0) {
    return { error: "Both diseased (TP + FN) and non-diseased (FP + TN) totals must be > 0." };
  }

  const alpha = opts?.alpha ?? 0.05;
  const z = normalQuantile(1 - alpha / 2);
  const total = diseased + healthy;
  const studyPrevalence = diseased / total;

  const sensitivity = wilsonCi(tp, diseased, z);
  const specificity = wilsonCi(tn, healthy, z);
  const ppv = wilsonCi(tp, tp + fp, z);
  const npv = wilsonCi(tn, tn + fn, z);
  const accuracy = wilsonCi(tp + tn, total, z);

  // Diseased/healthy totals are > 0 above, so sens/spec are defined.
  const sens = sensitivity.value ?? 0;
  const spec = specificity.value ?? 0;

  const lrPosVal = 1 - spec > 0 ? sens / (1 - spec) : null;
  const lrPosSe =
    tp > 0 && fp > 0
      ? Math.sqrt(1 / tp - 1 / diseased + 1 / fp - 1 / healthy)
      : null;
  const lrPositive = logRatioCi(lrPosVal, lrPosSe, z);

  const lrNegVal = spec > 0 ? (1 - sens) / spec : null;
  const lrNegSe =
    fn > 0 && tn > 0
      ? Math.sqrt(1 / fn - 1 / diseased + 1 / tn - 1 / healthy)
      : null;
  const lrNegative = logRatioCi(lrNegVal, lrNegSe, z);

  const dorVal = fp > 0 && fn > 0 ? (tp * tn) / (fp * fn) : null;
  const dorSe =
    tp > 0 && fp > 0 && fn > 0 && tn > 0
      ? Math.sqrt(1 / tp + 1 / fp + 1 / fn + 1 / tn)
      : null;
  const dor = logRatioCi(dorVal, dorSe, z);

  const youdenJ = sens + spec - 1;
  const f1Denom = 2 * tp + fp + fn;
  const f1Score = f1Denom > 0 ? (2 * tp) / f1Denom : 0;

  const adjustedPrevalence = opts?.prevalence ?? studyPrevalence;
  if (!(adjustedPrevalence > 0 && adjustedPrevalence < 1)) {
    return { error: "Target prevalence must lie strictly between 0 and 1." };
  }
  const ppvDenom = sens * adjustedPrevalence + (1 - spec) * (1 - adjustedPrevalence);
  const npvDenom = spec * (1 - adjustedPrevalence) + (1 - sens) * adjustedPrevalence;
  const adjustedPpv = ppvDenom > 0 ? (sens * adjustedPrevalence) / ppvDenom : null;
  const adjustedNpv = npvDenom > 0 ? (spec * (1 - adjustedPrevalence)) / npvDenom : null;

  return {
    counts: { tp, fp, fn, tn },
    total,
    studyPrevalence,
    sensitivity,
    specificity,
    ppv,
    npv,
    accuracy,
    lrPositive,
    lrNegative,
    dor,
    youdenJ,
    f1Score,
    adjustedPrevalence,
    adjustedPpv,
    adjustedNpv,
  };
}
