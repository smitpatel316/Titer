// Pure method-comparison agreement engine: Lin's CCC, Bland-Altman LoA & proportional bias (Roadmap S2-13).
import { centralTCdf, centralTQuantile, normalQuantile } from "../distributions";

export type CccGrade = "almost-perfect" | "substantial" | "moderate" | "poor";

export interface MethodAgreementResult {
  n: number;
  meanRef: number;
  meanNew: number;
  bias: number;
  biasCiLow: number;
  biasCiHigh: number;
  sdDiff: number;
  loaLow: number;
  loaHigh: number;
  rmse: number;
  pearsonR: number;
  biasCorrectionCb: number;
  linsCcc: number;
  /** Null when the Fisher-z CI is undefined (n <= 3, |r| or |CCC| ~ 0 or 1). */
  linsCccCiLow: number | null;
  linsCccCiHigh: number | null;
  propBiasSlope: number;
  propBiasPValue: number;
  proportionalBiasDetected: boolean;
  grade: CccGrade;
}

export function computeMethodAgreement(
  reference: readonly number[],
  candidate: readonly number[],
  opts?: { alpha?: number },
): MethodAgreementResult | { error: string } {
  if (reference.length !== candidate.length) {
    return {
      error: `Reference (${reference.length}) and candidate (${candidate.length}) series must have equal length.`,
    };
  }
  const n = reference.length;
  if (n < 3) {
    return { error: "At least 3 paired measurements are required for method comparison." };
  }
  if (reference.some((v) => !Number.isFinite(v)) || candidate.some((v) => !Number.isFinite(v))) {
    return { error: "All paired measurements must be finite numbers." };
  }

  const alpha = opts?.alpha ?? 0.05;
  const meanRef = reference.reduce((a, b) => a + b, 0) / n;
  const meanNew = candidate.reduce((a, b) => a + b, 0) / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sumSqDiff = 0;
  const diffs: number[] = [];
  const means: number[] = [];

  for (let i = 0; i < n; i++) {
    const x = reference[i]!;
    const y = candidate[i]!;
    const dx = x - meanRef;
    const dy = y - meanNew;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
    const d = y - x;
    diffs.push(d);
    means.push((x + y) / 2);
    sumSqDiff += d * d;
  }

  if (sxx === 0 || syy === 0) {
    return { error: "Reference and candidate measurements must each have non-zero variance." };
  }

  // Population-scaled moments (consistent 1/n denominator for Lin's CCC identity)
  const vx = sxx / n;
  const vy = syy / n;
  const vxy = sxy / n;
  const sdX = Math.sqrt(vx);
  const sdY = Math.sqrt(vy);

  const pearsonR = Math.max(-1, Math.min(1, vxy / (sdX * sdY)));
  const bias = meanNew - meanRef;
  const linsCcc = (2 * vxy) / (vx + vy + bias * bias);
  const biasCorrectionCb = pearsonR !== 0 ? linsCcc / pearsonR : 0;

  // Bland-Altman differences & 95% LoA
  const sdDiff = Math.sqrt(
    diffs.reduce((acc, d) => acc + (d - bias) ** 2, 0) / (n - 1),
  );
  const tCrit = centralTQuantile(1 - alpha / 2, n - 1);
  const seBias = sdDiff / Math.sqrt(n);
  const biasCiLow = bias - tCrit * seBias;
  const biasCiHigh = bias + tCrit * seBias;
  const zCrit = normalQuantile(1 - alpha / 2);
  const loaLow = bias - zCrit * sdDiff;
  const loaHigh = bias + zCrit * sdDiff;
  const rmse = Math.sqrt(sumSqDiff / n);

  // Lin (1989, 2000) Fisher-z 95% CI for CCC. Null — never a zero-width
  // point interval or NaN — when undefined: n <= 3, |CCC|/|r| ~ 1, or
  // r = 0, where term1 below is 0/0 (sweep 176 A8).
  let linsCccCiLow: number | null = null;
  let linsCccCiHigh: number | null = null;
  if (
    Math.abs(linsCcc) < 0.999999 &&
    Math.abs(pearsonR) < 0.999999 &&
    Math.abs(pearsonR) > 1e-12 &&
    n > 3
  ) {
    const zC = 0.5 * Math.log((1 + linsCcc) / (1 - linsCcc));
    const u = (meanRef - meanNew) / Math.sqrt(sdX * sdY);
    const term1 = ((1 - pearsonR ** 2) * linsCcc ** 2) / ((1 - linsCcc ** 2) * pearsonR ** 2);
    const term2 = (2 * linsCcc ** 3 * (1 - linsCcc) * u ** 2) / (pearsonR * (1 - linsCcc ** 2) ** 2);
    const term3 = (linsCcc ** 4 * u ** 4) / (2 * pearsonR ** 2 * (1 - linsCcc ** 2) ** 2);
    const seZ = Math.sqrt(Math.max(0, (term1 + term2 - term3) / (n - 2)));
    if (Number.isFinite(seZ)) {
      linsCccCiLow = Math.tanh(zC - zCrit * seZ);
      linsCccCiHigh = Math.tanh(zC + zCrit * seZ);
    }
  }

  // Proportional bias OLS: diff ~ mean
  const mBar = means.reduce((a, b) => a + b, 0) / n;
  const smm = means.reduce((acc, m) => acc + (m - mBar) ** 2, 0);
  const smd = means.reduce((acc, m, i) => acc + (m - mBar) * (diffs[i]! - bias), 0);
  let propBiasSlope = 0;
  let propBiasPValue = 1;
  if (smm > 0 && n > 2) {
    propBiasSlope = smd / smm;
    const intercept = bias - propBiasSlope * mBar;
    const sse = means.reduce(
      (acc, m, i) => acc + (diffs[i]! - (intercept + propBiasSlope * m)) ** 2,
      0,
    );
    const mse = sse / (n - 2);
    if (mse === 0) {
      propBiasPValue = propBiasSlope === 0 ? 1 : 0;
    } else {
      const seSlope = Math.sqrt(mse / smm);
      const tStat = Math.abs(propBiasSlope / seSlope);
      propBiasPValue = 2 * (1 - centralTCdf(tStat, n - 2));
    }
  }

  // McBride (2005) CCC grading
  const grade: CccGrade =
    linsCcc >= 0.99
      ? "almost-perfect"
      : linsCcc >= 0.95
        ? "substantial"
        : linsCcc >= 0.9
          ? "moderate"
          : "poor";

  return {
    n,
    meanRef,
    meanNew,
    bias,
    biasCiLow,
    biasCiHigh,
    sdDiff,
    loaLow,
    loaHigh,
    rmse,
    pearsonR,
    biasCorrectionCb,
    linsCcc,
    linsCccCiLow,
    linsCccCiHigh,
    propBiasSlope,
    propBiasPValue,
    proportionalBiasDetected: propBiasPValue < alpha,
    grade,
  };
}
