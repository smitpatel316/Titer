// Pure outlier detection suite: Grubbs' two-sided ESD, Tukey IQR fence & Modified Z-Score (Roadmap S2-17).
import { centralTCdf, centralTQuantile } from "../distributions";

export type OutlierMethod = "grubbs" | "tukey" | "modified-z";

export interface OutlierPointResult {
  index: number;
  value: number;
  score: number;
  isOutlier: boolean;
  severity: "none" | "mild" | "extreme";
}

export interface OutlierSummaryStats {
  n: number;
  mean: number;
  sd: number;
  median: number;
}

export interface OutlierSuiteResult {
  method: OutlierMethod;
  thresholdLabel: string;
  criticalValue: number;
  grubbsPValue: number | null;
  outlierCount: number;
  points: OutlierPointResult[];
  before: OutlierSummaryStats;
  after: OutlierSummaryStats | null;
}

function quantileSorted(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0]!;
  const pos = (n - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac;
}

function summaryStats(vals: readonly number[]): OutlierSummaryStats {
  const n = vals.length;
  const sorted = [...vals].sort((a, b) => a - b);
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const sd =
    n >= 2
      ? Math.sqrt(vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1))
      : 0;
  return { n, mean, sd, median: quantileSorted(sorted, 0.5) };
}

export function detectOutliers(
  values: readonly number[],
  opts?: {
    method?: OutlierMethod;
    alpha?: number;
    modifiedZThreshold?: number;
    tukeyMultiplier?: number;
  },
): OutlierSuiteResult | { error: string } {
  // Carry each value's index in the caller's array through the filter,
  // so reported indices are not shifted by dropped non-finite values.
  const entries = values
    .map((v, index) => ({ v, index }))
    .filter((e) => typeof e.v === "number" && Number.isFinite(e.v));
  const clean = entries.map((e) => e.v);
  if (clean.length < 3) {
    return { error: "At least 3 finite numeric values are required for outlier detection." };
  }

  const method = opts?.method ?? "grubbs";
  const alpha = opts?.alpha ?? 0.05;
  const modZThresh = opts?.modifiedZThreshold ?? 3.5;
  const tukeyK = opts?.tukeyMultiplier ?? 1.5;

  const n = clean.length;
  const before = summaryStats(clean);
  const sorted = [...clean].sort((a, b) => a - b);

  let points: OutlierPointResult[] = [];
  let thresholdLabel = "";
  let criticalValue = 0;
  let grubbsPValue: number | null = null;

  if (method === "grubbs") {
    const df = n - 2;
    const tCrit = centralTQuantile(1 - alpha / (2 * n), df);
    const gCrit = ((n - 1) / Math.sqrt(n)) * Math.sqrt((tCrit * tCrit) / (df + tCrit * tCrit));
    criticalValue = gCrit;
    thresholdLabel = `G_crit = ${gCrit.toFixed(3)} (α = ${alpha})`;

    let maxIdx = 0;
    let maxG = -1;
    const scores = clean.map((v, i) => {
      const g = before.sd > 0 ? Math.abs(v - before.mean) / before.sd : 0;
      if (g > maxG) {
        maxG = g;
        maxIdx = i;
      }
      return g;
    });

    if (before.sd > 0 && maxG > 0) {
      const denom = (n - 1) ** 2 - n * maxG * maxG;
      if (denom <= 0) {
        grubbsPValue = 0;
      } else {
        const tG = Math.sqrt((n * df * maxG * maxG) / denom);
        grubbsPValue = Math.min(1, 2 * n * (1 - centralTCdf(tG, df)));
      }
    } else {
      grubbsPValue = 1;
    }

    points = clean.map((v, i) => {
      const isOutlier = i === maxIdx && maxG > gCrit;
      return {
        index: entries[i]!.index,
        value: v,
        score: scores[i]!,
        isOutlier,
        severity: isOutlier ? (grubbsPValue !== null && grubbsPValue < 0.01 ? "extreme" : "mild") : "none",
      };
    });
  } else if (method === "tukey") {
    const q1 = quantileSorted(sorted, 0.25);
    const q3 = quantileSorted(sorted, 0.75);
    const iqr = q3 - q1;
    const loMild = q1 - tukeyK * iqr;
    const hiMild = q3 + tukeyK * iqr;
    const loExt = q1 - 3 * iqr;
    const hiExt = q3 + 3 * iqr;
    criticalValue = tukeyK;
    thresholdLabel = `Fence [${loMild.toFixed(2)}, ${hiMild.toFixed(2)}] (${tukeyK}×IQR)`;

    points = clean.map((v, i) => {
      // Signed distance beyond the quartiles, in IQR units; at IQR = 0
      // the sign still says which side of the median the point is on.
      const score =
        iqr > 0
          ? v < q1
            ? -(q1 - v) / iqr
            : v > q3
              ? (v - q3) / iqr
              : 0
          : v < before.median
            ? -Infinity
            : v > before.median
              ? Infinity
              : 0;
      const isOutlier = iqr > 0 ? v < loMild || v > hiMild : v !== before.median;
      const extreme = iqr > 0 ? v < loExt || v > hiExt : isOutlier;
      return {
        index: entries[i]!.index,
        value: v,
        score,
        isOutlier,
        severity: !isOutlier ? "none" : extreme ? "extreme" : "mild",
      };
    });
  } else {
    const absDevs = clean.map((v) => Math.abs(v - before.median)).sort((a, b) => a - b);
    const mad = quantileSorted(absDevs, 0.5);
    criticalValue = modZThresh;
    thresholdLabel = `|M_i| > ${modZThresh.toFixed(1)}`;

    points = clean.map((v, i) => {
      const mScore =
        mad > 0
          ? (0.6745 * (v - before.median)) / mad
          : v === before.median
            ? 0
            : v < before.median
              ? -Infinity
              : Infinity;
      const isOutlier = Math.abs(mScore) > modZThresh;
      return {
        index: entries[i]!.index,
        value: v,
        score: mScore,
        isOutlier,
        severity: !isOutlier ? "none" : Math.abs(mScore) > 5 ? "extreme" : "mild",
      };
    });
  }

  const kept = points.filter((p) => !p.isOutlier).map((p) => p.value);
  const outlierCount = clean.length - kept.length;
  const after = kept.length >= 1 ? summaryStats(kept) : null;

  return {
    method,
    thresholdLabel,
    criticalValue,
    grubbsPValue,
    outlierCount,
    points,
    before,
    after,
  };
}
