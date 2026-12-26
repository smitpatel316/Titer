// Pure standardized effect-size & NNT/NNH suite: Cohen's d, Hedges' g, Glass's Δ,
// CLES, point-biserial r, Chinn approximate OR, and NNT/NNH (Roadmap S2-16).
import { normalCdf, normalQuantile } from "../distributions";

export interface TwoGroupSummaryInput {
  n1: number;
  mean1: number;
  sd1: number;
  n2: number;
  mean2: number;
  sd2: number;
  alpha?: number;
}

export type EffectMagnitude = "negligible" | "small" | "medium" | "large";

export interface TwoGroupEffectSizeResult {
  cohensD: number;
  hedgesG: number;
  hedgesGCiLow: number;
  hedgesGCiHigh: number;
  glassDelta: number | null;
  pointBiserialR: number;
  clesPct: number;
  approxOddsRatio: number;
  magnitude: EffectMagnitude;
}

export function computeTwoGroupEffectSizes(
  input: TwoGroupSummaryInput,
): TwoGroupEffectSizeResult | { error: string } {
  const { n1, mean1, sd1, n2, mean2, sd2 } = input;
  const alpha = input.alpha ?? 0.05;

  if (!Number.isInteger(n1) || n1 < 2 || !Number.isInteger(n2) || n2 < 2) {
    return { error: "Group sample sizes (n1, n2) must be integers >= 2." };
  }
  if (![mean1, sd1, mean2, sd2].every(Number.isFinite)) {
    return { error: "Group means and SDs must be finite numbers." };
  }
  if (sd1 < 0 || sd2 < 0) {
    return { error: "Standard deviations must be >= 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must lie strictly between 0 and 1." };
  }

  const df = n1 + n2 - 2;
  const pooledVar = ((n1 - 1) * sd1 * sd1 + (n2 - 1) * sd2 * sd2) / df;
  if (pooledVar <= 0) {
    return { error: "Pooled standard deviation must be > 0." };
  }
  const sdPooled = Math.sqrt(pooledVar);
  const diff = mean1 - mean2;

  const cohensD = diff / sdPooled;
  const jFactor = 1 - 3 / (4 * df - 1);
  const hedgesG = cohensD * jFactor;

  const zCrit = normalQuantile(1 - alpha / 2);
  const seG = Math.sqrt((n1 + n2) / (n1 * n2) + (hedgesG * hedgesG) / (2 * (n1 + n2)));
  const hedgesGCiLow = hedgesG - zCrit * seG;
  const hedgesGCiHigh = hedgesG + zCrit * seG;

  const glassDelta = sd2 > 0 ? diff / sd2 : null;
  const aFactor = ((n1 + n2) * (n1 + n2)) / (n1 * n2);
  const pointBiserialR = cohensD / Math.sqrt(cohensD * cohensD + aFactor);
  const clesPct = 100 * normalCdf(cohensD / Math.SQRT2);
  const approxOddsRatio = Math.exp((cohensD * Math.PI) / Math.sqrt(3));

  const absD = Math.abs(cohensD);
  const magnitude: EffectMagnitude =
    absD < 0.2 ? "negligible" : absD < 0.5 ? "small" : absD < 0.8 ? "medium" : "large";

  return {
    cohensD,
    hedgesG,
    hedgesGCiLow,
    hedgesGCiHigh,
    glassDelta,
    pointBiserialR,
    clesPct,
    approxOddsRatio,
    magnitude,
  };
}

export function computeNntFromRates(
  controlRate: number,
  treatmentRate: number,
): { arr: number; rrr: number | null; nnt: number | null; label: "NNT" | "NNH" | "No difference" } | { error: string } {
  if (!Number.isFinite(controlRate) || controlRate < 0 || controlRate > 1) {
    return { error: "Control event rate must lie in [0, 1]." };
  }
  if (!Number.isFinite(treatmentRate) || treatmentRate < 0 || treatmentRate > 1) {
    return { error: "Treatment event rate must lie in [0, 1]." };
  }
  const arr = controlRate - treatmentRate;
  const rrr = controlRate > 0 ? arr / controlRate : null;
  if (Math.abs(arr) < 1e-12) {
    return { arr: 0, rrr, nnt: null, label: "No difference" };
  }
  return {
    arr,
    rrr,
    nnt: 1 / Math.abs(arr),
    label: arr > 0 ? "NNT" : "NNH",
  };
}
