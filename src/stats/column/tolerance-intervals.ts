// Parametric & Nonparametric Statistical Tolerance Intervals — ISO 16269-6 / GMP (Roadmap S2-54).
import {
  centralChiSquareQuantile,
  noncentralTCdf,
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
  while (noncentralTCdf(lo, df, delta) > conf) lo -= 10;
  while (noncentralTCdf(hi, df, delta) < conf) hi += 20;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    const cdf = noncentralTCdf(mid, df, delta);
    if (cdf < conf) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-10) break;
  }
  return (0.5 * (lo + hi)) / sqrtN;
}

function wilksTwoSidedConf(m: number, p: number): number {
  return Math.max(0, Math.min(1, 1 - Math.pow(p, m) - m * (1 - p) * Math.pow(p, m - 1)));
}

function wilksMinN(p: number, conf: number, sided: ToleranceSided): number {
  if (sided !== "two-sided") {
    return Math.max(1, Math.ceil(Math.log(1 - conf) / Math.log(p)));
  }
  for (let m = 2; m <= 1_000_000; m++) {
    if (wilksTwoSidedConf(m, p) >= conf) return m;
  }
  return 1_000_000;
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

  if (sided === "two-sided") {
    const r = solveTwoSidedR(n, coverageP);
    const chi2Low = centralChiSquareQuantile(1 - confidence, n - 1);
    kFactor = r * Math.sqrt((n - 1) / chi2Low);
    paramLower = mean - kFactor * sd;
    paramUpper = mean + kFactor * sd;
    npLower = sorted[0]!;
    npUpper = sorted[n - 1]!;
  } else {
    kFactor = solveOneSidedK(n, coverageP, confidence);
    if (sided === "upper") {
      paramLower = null;
      paramUpper = mean + kFactor * sd;
      npLower = null;
      npUpper = sorted[n - 1]!;
    } else {
      paramLower = mean - kFactor * sd;
      paramUpper = null;
      npLower = sorted[0]!;
      npUpper = null;
    }
  }

  const npMinN = wilksMinN(coverageP, confidence, sided);
  const npAchieved = n >= npMinN;
  const npAchievedConfidence =
    sided === "two-sided"
      ? wilksTwoSidedConf(n, coverageP)
      : Math.max(0, Math.min(1, 1 - Math.pow(coverageP, n)));

  const table: TableData = {
    columns: ["Method", "Lower Bound", "Upper Bound", "Factor / n_min", "Status"],
    rows: [
      [
        `Parametric (${sided})`,
        fmt(paramLower),
        fmt(paramUpper),
        `k = ${kFactor.toFixed(3)}`,
        `${Math.round(coverageP * 100)}% / ${Math.round(confidence * 100)}%`,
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
    npAchievedConfidence,
    npLower,
    npUpper,
    table,
  };
}
