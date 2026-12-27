// Parametric & Nonparametric Statistical Tolerance Intervals — ISO 16269-6 / GMP (Roadmap S2-54).
import {
  centralChiSquareQuantile,
  noncentralTCdf,
  regularizedIncompleteBeta,
  normalCdf,
  normalPdf,
  normalQuantile,
} from "../distributions";
import type { TableData } from "../../store/types";

export type ToleranceSided = "two-sided" | "upper" | "lower";

export interface ToleranceOptions {
  coverageP?: number;
  confidence?: number;
  sided?: ToleranceSided;
}

export interface ToleranceIntervalResult {
  n: number;
  mean: number;
  sd: number;
  coverageP: number;
  confidence: number;
  sided: ToleranceSided;
  kFactor: number;
  paramLower: number | null;
  paramUpper: number | null;
  npMinN: number;
  npAchieved: boolean;
  /** Ranks (1-based) of the nonparametric order statistics used, if any. */
  npLowerRank: number | null;
  npUpperRank: number | null;
  npAchievedConfidence: number;
  npLower: number | null;
  npUpper: number | null;
  table: TableData;
}

// Wald-Wolfowitz / Howe exact root of Φ(1/√n + r) - Φ(1/√n - r) = p
function solveTwoSidedR(n: number, p: number): number {
  const mu = 1 / Math.sqrt(n);
  let r = normalQuantile(0.5 + p / 2) * Math.sqrt(1 + 1 / n);
  for (let i = 0; i < 40; i++) {
    const f = normalCdf(mu + r) - normalCdf(mu - r) - p;
    const df = normalPdf(mu + r, 0, 1) + normalPdf(mu - r, 0, 1);
    if (Math.abs(f) < 1e-12 || df <= 1e-18) break;
    const step = f / df;
    r = Math.max(1e-9, r - step);
    if (Math.abs(step) < 1e-12) break;
  }
  return r;
}

// Exact one-sided tolerance factor k1 = t_{df, delta}^{-1}(confidence) / √n
function solveOneSidedK(n: number, p: number, conf: number): number {
  const df = n - 1;
  const sqrtN = Math.sqrt(n);
  const delta = normalQuantile(p) * sqrtN;
  let lo = delta - 5;
  let hi = delta + 40;
  // Bounded bracket expansion with finiteness checks: a NaN CDF must not
  // silently produce a garbage k (or loop forever).
  for (let i = 0; i < 200 && noncentralTCdf(lo, df, delta) > conf; i++) lo -= 10;
  for (let i = 0; i < 200 && noncentralTCdf(hi, df, delta) < conf; i++) hi += 20;
  if (!Number.isFinite(noncentralTCdf(lo, df, delta)) || !Number.isFinite(noncentralTCdf(hi, df, delta))) {
    return Number.NaN;
  }
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    const cdf = noncentralTCdf(mid, df, delta);
    if (!Number.isFinite(cdf)) return Number.NaN;
    if (cdf < conf) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-10) break;
  }
  return (0.5 * (lo + hi)) / sqrtN;
}

/** P(Bin(n, p) <= k) = I_{1-p}(n-k, k+1); stable at large n. */
function binomCdfLe(n: number, p: number, k: number): number {
  if (k < 0) return 0;
  if (k >= n) return 1;
  return Math.max(0, Math.min(1, regularizedIncompleteBeta(1 - p, n - k, k + 1)));
}

/**
 * Confidence that [X_(l), X_(l+d)] covers >= p of the population depends
 * only on the rank gap d: coverage ~ Beta(d, n−d+1), so
 * P(coverage >= p) = P(Bin(n, p) <= d−1). At d = n−1 this is Wilks'
 * 1 − p^n − n(1−p)p^{n−1}.
 */
function twoSidedRankConf(n: number, p: number, d: number): number {
  return binomCdfLe(n, p, d - 1);
}

function wilksTwoSidedConf(m: number, p: number): number {
  return Math.max(0, Math.min(1, 1 - Math.pow(p, m) - m * (1 - p) * Math.pow(p, m - 1)));
}

function wilksMinN(p: number, conf: number, sided: ToleranceSided): number {
  if (sided !== "two-sided") {
    return Math.max(1, Math.ceil(Math.log(1 - conf) / Math.log(p)));
  }
  // Binary search (monotone in m); no silent 1e6 cap and no 1e6-iteration
  // scan per keystroke for extreme coverage/confidence.
  let lo = 2;
  let hi = 4;
  while (wilksTwoSidedConf(hi, p) < conf && hi < 2 ** 40) hi *= 2;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (wilksTwoSidedConf(mid, p) >= conf) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function fmtPct(frac: number): string {
  const v = frac * 100;
  return `${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

function fmt(v: number | null, digits = 3): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

export function computeToleranceIntervals(
  values: number[],
  opts: ToleranceOptions = {},
): ToleranceIntervalResult | { error: string } {
  const coverageP = opts.coverageP ?? 0.95;
  const confidence = opts.confidence ?? 0.95;
  const sided: ToleranceSided = opts.sided ?? "two-sided";

  if (!Number.isFinite(coverageP) || coverageP <= 0 || coverageP >= 1) {
    return { error: "Coverage proportion (p) must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(confidence) || confidence <= 0 || confidence >= 1) {
    return { error: "Confidence level must be strictly between 0 and 1." };
  }
  if (!Array.isArray(values) || values.length < 3) {
    return { error: "Tolerance intervals require at least 3 observations." };
  }
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) {
      return { error: `Observation ${i + 1} is not a finite number.` };
    }
  }

  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  let sse = 0;
  for (const v of values) {
    const d = v - mean;
    sse += d * d;
  }
  const sd = Math.sqrt(sse / (n - 1));
  if (sd === 0) {
    return { error: "All observations are identical (zero variance)." };
  }

  const sorted = [...values].sort((a, b) => a - b);
  let kFactor: number;
  let paramLower: number | null;
  let paramUpper: number | null;
  let npLower: number | null;
  let npUpper: number | null;
  let npLowerRank: number | null = null;
  let npUpperRank: number | null = null;
  let npAchievedConfidence: number;

  if (sided === "two-sided") {
    const r = solveTwoSidedR(n, coverageP);
    const chi2Low = centralChiSquareQuantile(1 - confidence, n - 1);
    kFactor = r * Math.sqrt((n - 1) / chi2Low);
    paramLower = mean - kFactor * sd;
    paramUpper = mean + kFactor * sd;
    // Narrowest symmetric order-statistic interval meeting the confidence
    // (min/max only when n is too small to trim), instead of always min/max.
    let d = n - 1;
    while (d > 1 && twoSidedRankConf(n, coverageP, d - 1) >= confidence) d--;
    const lRank = Math.floor((n - d) / 2) + 1; // 1-based, symmetric
    npLowerRank = lRank;
    npUpperRank = lRank + d;
    npLower = sorted[lRank - 1]!;
    npUpper = sorted[lRank + d - 1]!;
    npAchievedConfidence = twoSidedRankConf(n, coverageP, d);
  } else {
    kFactor = solveOneSidedK(n, coverageP, confidence);
    if (sided === "upper") {
      paramLower = null;
      paramUpper = mean + kFactor * sd;
      npLower = null;
      // Smallest rank u with P(Bin(n,p) <= u-1) >= confidence.
      let u = n;
      while (u > 1 && binomCdfLe(n, coverageP, u - 2) >= confidence) u--;
      npUpperRank = u;
      npUpper = sorted[u - 1]!;
      npAchievedConfidence = binomCdfLe(n, coverageP, u - 1);
    } else {
      paramLower = mean - kFactor * sd;
      paramUpper = null;
      npUpper = null;
      let l = 1;
      while (l < n && binomCdfLe(n, coverageP, n - l - 1) >= confidence) l++;
      npLowerRank = l;
      npLower = sorted[l - 1]!;
      npAchievedConfidence = binomCdfLe(n, coverageP, n - l);
    }
  }
  if (!Number.isFinite(kFactor)) {
    return { error: "Tolerance factor computation failed (non-finite k)." };
  }

  const npMinN = wilksMinN(coverageP, confidence, sided);
  const npAchieved = npAchievedConfidence >= confidence;

  const table: TableData = {
    columns: ["Method", "Lower Bound", "Upper Bound", "Factor / n_min", "Status"],
    rows: [
      [
        `Parametric (${sided})`,
        fmt(paramLower),
        fmt(paramUpper),
        `k = ${kFactor.toFixed(3)}`,
        `${fmtPct(coverageP)} / ${fmtPct(confidence)}`,
      ],
      [
        `Nonparametric (Wilks ${sided})`,
        fmt(npLower),
        fmt(npUpper),
        `n_min = ${npMinN}`,
        npAchieved
          ? `Achieved (${(npAchievedConfidence * 100).toFixed(1)}%)`
          : `Underpowered (n=${n}, ${(npAchievedConfidence * 100).toFixed(1)}%)`,
      ],
    ],
  };

  return {
    n,
    mean,
    sd,
    coverageP,
    confidence,
    sided,
    kFactor,
    paramLower,
    paramUpper,
    npMinN,
    npAchieved,
    npLowerRank,
    npUpperRank,
    npAchievedConfidence,
    npLower,
    npUpper,
    table,
  };
}
