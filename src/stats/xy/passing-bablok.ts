// Pure Passing-Bablok (1983) nonparametric method-comparison regression engine (Roadmap S2-21).
// Distinct from deming-regression.ts (parametric) and method-agreement.ts (Lin's CCC / Bland-Altman).
import { normalQuantile } from "../distributions";

export interface PassingBablokResult {
  n: number;
  slopeCount: number;
  offsetK: number;
  slope: number;
  slopeCiLow: number;
  slopeCiHigh: number;
  intercept: number;
  interceptCiLow: number;
  interceptCiHigh: number;
  proportionalBias: boolean;
  constantBias: boolean;
  cusumH: number;
  cusumCritical05: number;
  cusumCritical01: number;
  linear: boolean;
  alpha: number;
  summary: string;
}

function medianSorted(sorted: readonly number[]): number {
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function medianOf(values: readonly number[]): number {
  return medianSorted([...values].sort((a, b) => a - b));
}

export function runPassingBablok(
  x: readonly number[],
  y: readonly number[],
  opts?: { alpha?: number },
): PassingBablokResult | { error: string } {
  if (x.length !== y.length) {
    return { error: `X (${x.length}) and Y (${y.length}) must have equal length.` };
  }
  const n = x.length;
  if (n < 3) {
    return { error: "At least 3 paired observations are required for Passing-Bablok regression." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { error: "All observations must be finite numbers." };
  }
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }

  const allSameX = x.every((v) => v === x[0]);
  if (allSameX) {
    return { error: "X values cannot all be identical." };
  }

  const slopes: number[] = [];
  let kNeg = 0;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = x[j]! - x[i]!;
      const dy = y[j]! - y[i]!;
      if (dx === 0 && dy === 0) continue;
      if (dx === 0) {
        if (dy > 0) {
          slopes.push(Number.POSITIVE_INFINITY);
        } else {
          slopes.push(Number.NEGATIVE_INFINITY);
          kNeg++;
        }
        continue;
      }
      const s = dy / dx;
      if (Math.abs(s + 1) < 1e-12) continue; // exclude exact -1 per Passing & Bablok (1983)
      slopes.push(s);
      if (s < -1) kNeg++;
    }
  }

  const N = slopes.length;
  if (N === 0) {
    return { error: "No valid pairwise slopes remain after exclusions." };
  }
  slopes.sort((a, b) => a - b);

  // Shifted median index (0-based):
  // odd N: idx = (N - 1)/2 + kNeg
  // even N: average of N/2 - 1 + kNeg and N/2 + kNeg
  const clamp = (idx: number) => Math.max(0, Math.min(N - 1, idx));
  let slope: number;
  if (N % 2 === 1) {
    slope = slopes[clamp((N - 1) / 2 + kNeg)]!;
  } else {
    slope =
      0.5 *
      (slopes[clamp(N / 2 - 1 + kNeg)]! + slopes[clamp(N / 2 + kNeg)]!);
  }

  if (!Number.isFinite(slope)) {
    return { error: "Estimated Passing-Bablok slope is non-finite (degenerate vertical pairs)." };
  }

  // Passing & Bablok (1983) CI using normal approximation C_alpha
  const z = normalQuantile(1 - alpha / 2);
  const cAlpha = z * Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18);
  const m1 = Math.round((N - cAlpha) / 2);
  const m2 = N - m1 + 1;
  const slopeCiLow = slopes[clamp(m1 + kNeg - 1)]!;
  const slopeCiHigh = slopes[clamp(m2 + kNeg - 1)]!;

  const intercept = medianOf(y.map((yi, i) => yi - slope * x[i]!));
  const intCandidatesA = Number.isFinite(slopeCiHigh)
    ? medianOf(y.map((yi, i) => yi - slopeCiHigh * x[i]!))
    : Number.NEGATIVE_INFINITY;
  const intCandidatesB = Number.isFinite(slopeCiLow)
    ? medianOf(y.map((yi, i) => yi - slopeCiLow * x[i]!))
    : Number.POSITIVE_INFINITY;
  const interceptCiLow = Math.min(intCandidatesA, intCandidatesB);
  const interceptCiHigh = Math.max(intCandidatesA, intCandidatesB);

  // CUSUM test for linearity (Passing & Bablok 1983)
  const projected = x.map((xi, i) => {
    const yi = y[i]!;
    const dist =
      slope > 0
        ? (xi + yi / slope - intercept / slope) / Math.sqrt(1 + 1 / (slope * slope))
        : xi;
    const residual = yi - (intercept + slope * xi);
    return { dist, residual };
  });
  projected.sort((a, b) => a.dist - b.dist);

  const lPos = projected.filter((p) => p.residual > 1e-12).length;
  const lNeg = projected.filter((p) => p.residual < -1e-12).length;
  const active = lPos + lNeg;
  let cusumH = 0;
  if (lPos > 0 && lNeg > 0) {
    const posScore = Math.sqrt(lNeg / lPos);
    const negScore = -Math.sqrt(lPos / lNeg);
    let running = 0;
    for (const p of projected) {
      if (p.residual > 1e-12) running += posScore;
      else if (p.residual < -1e-12) running += negScore;
      const absVal = Math.abs(running);
      if (absVal > cusumH) cusumH = absVal;
    }
  }
  const cusumCritical05 = 1.36 * Math.sqrt(active);
  const cusumCritical01 = 1.63 * Math.sqrt(active);
  const linear = cusumH <= cusumCritical05;

  const proportionalBias = slopeCiLow > 1 || slopeCiHigh < 1;
  const constantBias = interceptCiLow > 0 || interceptCiHigh < 0;

  const issues: string[] = [];
  if (proportionalBias) issues.push("proportional bias");
  if (constantBias) issues.push("constant bias");
  if (!linear) issues.push("non-linearity (CUSUM p < 0.05)");
  const summary =
    issues.length === 0
      ? "Methods agree without significant constant, proportional, or linearity deviations."
      : `Detected: ${issues.join(", ")}.`;

  return {
    n,
    slopeCount: N,
    offsetK: kNeg,
    slope,
    slopeCiLow,
    slopeCiHigh,
    intercept,
    interceptCiLow,
    interceptCiHigh,
    proportionalBias,
    constantBias,
    cusumH,
    cusumCritical05,
    cusumCritical01,
    linear,
    alpha,
    summary,
  };
}
