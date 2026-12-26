// Clinical Laboratory Reference Intervals — CLSI EP28-A3c (Roadmap S2-44).
// Nonparametric percentile (exact binomial 90% CI for n >= 120), parametric, Box-Cox,
// and Dixon-Reed D/R outlier screen.
import { binomialPmf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface ReferenceIntervalOptions {
  alpha?: number;
  ciLevel?: number;
  excludeDixonOutliers?: boolean;
}

export interface DixonReedCheck {
  lowValue: number;
  lowRatio: number;
  lowSuspect: boolean;
  highValue: number;
  highRatio: number;
  highSuspect: boolean;
}

export interface LimitWithCi {
  value: number;
  ciLow: number | null;
  ciHigh: number | null;
}

export interface ReferenceIntervalMethodResult {
  method: string;
  lower: LimitWithCi;
  upper: LimitWithCi;
  lambda?: number;
  note: string;
}

export interface ReferenceIntervalResult {
  nRaw: number;
  nUsed: number;
  excludedValues: number[];
  alpha: number;
  ciLevel: number;
  mean: number;
  sd: number;
  median: number;
  dixon: DixonReedCheck;
  nonparametric: ReferenceIntervalMethodResult;
  parametric: ReferenceIntervalMethodResult;
  boxCox: ReferenceIntervalMethodResult | null;
  warnings: string[];
  table: TableData;
}

function interpolatePercentile(sorted: number[], p: number): number {
  const n = sorted.length;
  const r = Math.max(1, Math.min(n, p * (n + 1)));
  const lo = Math.floor(r);
  const hi = Math.ceil(r);
  const frac = r - lo;
  if (lo === hi) return sorted[lo - 1]!;
  return sorted[lo - 1]! + frac * (sorted[hi - 1]! - sorted[lo - 1]!);
}

function exactBinomialOrderCi(
  sorted: number[],
  p: number,
  ciLevel: number,
): { ciLow: number; ciHigh: number } | null {
  const n = sorted.length;
  if (n < 120) return null;

  const targetRank = p * (n + 1);
  const pmf = new Array<number>(n + 1);
  for (let k = 0; k <= n; k++) {
    pmf[k] = binomialPmf(k, n, p);
  }
  const pref = new Array<number>(n + 2).fill(0);
  for (let k = 0; k <= n; k++) {
    pref[k + 1] = pref[k]! + pmf[k]!;
  }

  let bestWidth = Infinity;
  let bestCenterDist = Infinity;
  let bestLow = 1;
  let bestHigh = n;
  let found = false;

  // Coverage of order-statistic interval [X_(i), X_(j)] is P(i <= K <= j - 1)
  for (let i = 1; i < n; i++) {
    for (let j = i + 1; j <= n; j++) {
      if (j - i > bestWidth) break;
      const cov = pref[j]! - pref[i]!;
      if (cov >= ciLevel) {
        const width = j - i;
        const centerDist = Math.abs(0.5 * (i + j) - targetRank);
        if (width < bestWidth || (width === bestWidth && centerDist < bestCenterDist)) {
          bestWidth = width;
          bestCenterDist = centerDist;
          bestLow = i;
          bestHigh = j;
          found = true;
        }
        break;
      }
    }
  }

  if (!found) return null;
  return { ciLow: sorted[bestLow - 1]!, ciHigh: sorted[bestHigh - 1]! };
}

function computeDixon(sorted: number[]): DixonReedCheck {
  const n = sorted.length;
  const range = sorted[n - 1]! - sorted[0]!;
  const lowRatio = range > 0 ? (sorted[1]! - sorted[0]!) / range : 0;
  const highRatio = range > 0 ? (sorted[n - 1]! - sorted[n - 2]!) / range : 0;
  const threshold = 1 / 3;
  return {
    lowValue: sorted[0]!,
    lowRatio,
    lowSuspect: lowRatio > threshold,
    highValue: sorted[n - 1]!,
    highRatio,
    highSuspect: highRatio > threshold,
  };
}

function boxCoxTransform(x: number, lambda: number): number {
  if (Math.abs(lambda) < 1e-5) return Math.log(x);
  return (Math.pow(x, lambda) - 1) / lambda;
}

function boxCoxInverse(y: number, lambda: number): number | null {
  if (Math.abs(lambda) < 1e-5) return Math.exp(y);
  const inner = lambda * y + 1;
  if (inner <= 0) return null;
  const val = Math.pow(inner, 1 / lambda);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function boxCoxLogLik(values: number[], sumLogX: number, lambda: number): number {
  const n = values.length;
  let sum = 0;
  const transformed = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const y = boxCoxTransform(values[i]!, lambda);
    transformed[i] = y;
    sum += y;
  }
  const mean = sum / n;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const d = transformed[i]! - mean;
    sse += d * d;
  }
  const varPop = sse / n;
  if (!Number.isFinite(varPop) || varPop <= 0) return -Infinity;
  return -(n / 2) * Math.log(varPop) + (lambda - 1) * sumLogX;
}

function optimizeBoxCoxLambda(values: number[]): number {
  const sumLogX = values.reduce((acc, v) => acc + Math.log(v), 0);
  let bestLambda = 0;
  let bestLl = -Infinity;

  for (let step = -40; step <= 40; step++) {
    const lam = step * 0.05;
    const ll = boxCoxLogLik(values, sumLogX, lam);
    if (ll > bestLl) {
      bestLl = ll;
      bestLambda = lam;
    }
  }

  // Golden-section refinement on [bestLambda - 0.05, bestLambda + 0.05]
  let a = Math.max(-2, bestLambda - 0.05);
  let b = Math.min(2, bestLambda + 0.05);
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = boxCoxLogLik(values, sumLogX, c);
  let fd = boxCoxLogLik(values, sumLogX, d);

  for (let i = 0; i < 32 && b - a > 1e-4; i++) {
    if (fc < fd) {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = boxCoxLogLik(values, sumLogX, d);
    } else {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = boxCoxLogLik(values, sumLogX, c);
    }
  }

  return 0.5 * (a + b);
}

function meanAndSd(values: number[]): { mean: number; sd: number } {
  const n = values.length;
  const mean = values.reduce((acc, v) => acc + v, 0) / n;
  let sse = 0;
  for (const v of values) {
    const d = v - mean;
    sse += d * d;
  }
  return { mean, sd: Math.sqrt(sse / (n - 1)) };
}

function fmt(v: number | null, digits = 2): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

function fmtCi(ciLow: number | null, ciHigh: number | null): string {
  if (ciLow === null || ciHigh === null) return "—";
  return `[${ciLow.toFixed(2)}, ${ciHigh.toFixed(2)}]`;
}

export function computeReferenceIntervals(
  input: number[],
  opts: ReferenceIntervalOptions = {},
): ReferenceIntervalResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const ciLevel = opts.ciLevel ?? 0.9;
  const excludeDixon = opts.excludeDixonOutliers ?? false;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(ciLevel) || ciLevel <= 0 || ciLevel >= 1) {
    return { error: "CI level must be strictly between 0 and 1." };
  }
  if (!Array.isArray(input) || input.length === 0) {
    return { error: "Provide at least 20 finite reference values." };
  }
  for (let i = 0; i < input.length; i++) {
    if (!Number.isFinite(input[i])) {
      return { error: `Observation ${i + 1} is not a finite number.` };
    }
  }
  if (input.length < 20) {
    return { error: `Need at least 20 reference observations (received ${input.length}).` };
  }

  const sortedRaw = [...input].sort((a, b) => a - b);
  const dixon = computeDixon(sortedRaw);
  const excludedValues: number[] = [];
  let working = sortedRaw;

  if (excludeDixon && (dixon.lowSuspect || dixon.highSuspect)) {
    const start = dixon.lowSuspect ? 1 : 0;
    const end = dixon.highSuspect ? sortedRaw.length - 1 : sortedRaw.length;
    if (dixon.lowSuspect) excludedValues.push(sortedRaw[0]!);
    if (dixon.highSuspect) excludedValues.push(sortedRaw[sortedRaw.length - 1]!);
    working = sortedRaw.slice(start, end);
    if (working.length < 20) {
      return { error: "Fewer than 20 observations remain after Dixon-Reed outlier exclusion." };
    }
  }

  const n = working.length;
  const { mean, sd } = meanAndSd(working);
  if (sd === 0) {
    return { error: "All reference values are identical (zero variance)." };
  }
  const median = interpolatePercentile(working, 0.5);

  const warnings: string[] = [];
  if (dixon.lowSuspect) {
    warnings.push(`Dixon-Reed flagged low extreme ${dixon.lowValue.toFixed(2)} (D/R=${dixon.lowRatio.toFixed(2)}).`);
  }
  if (dixon.highSuspect) {
    warnings.push(`Dixon-Reed flagged high extreme ${dixon.highValue.toFixed(2)} (D/R=${dixon.highRatio.toFixed(2)}).`);
  }

  // Nonparametric (CLSI EP28-A3c)
  const pLow = alpha / 2;
  const pHigh = 1 - alpha / 2;
  const npLower = interpolatePercentile(working, pLow);
  const npUpper = interpolatePercentile(working, pHigh);
  const npLowCi = exactBinomialOrderCi(working, pLow, ciLevel);
  const npHighCi = exactBinomialOrderCi(working, pHigh, ciLevel);
  if (n < 120) {
    warnings.push("n < 120: CLSI EP28-A3c recommends n >= 120 for nonparametric 90% CIs.");
  }

  const nonparametric: ReferenceIntervalMethodResult = {
    method: "Nonparametric (CLSI EP28-A3c)",
    lower: {
      value: npLower,
      ciLow: npLowCi?.ciLow ?? null,
      ciHigh: npLowCi?.ciHigh ?? null,
    },
    upper: {
      value: npUpper,
      ciLow: npHighCi?.ciLow ?? null,
      ciHigh: npHighCi?.ciHigh ?? null,
    },
    note: n >= 120 ? "Exact binomial CI" : "n < 120 (CI omitted)",
  };

  // Parametric
  const zRef = normalQuantile(pHigh);
  const zCi = normalQuantile(0.5 + ciLevel / 2);
  const paramSe = sd * Math.sqrt(1 / n + (zRef * zRef) / (2 * (n - 1)));
  const pLowerVal = mean - zRef * sd;
  const pUpperVal = mean + zRef * sd;

  const parametric: ReferenceIntervalMethodResult = {
    method: "Parametric (Gaussian)",
    lower: {
      value: pLowerVal,
      ciLow: pLowerVal - zCi * paramSe,
      ciHigh: pLowerVal + zCi * paramSe,
    },
    upper: {
      value: pUpperVal,
      ciLow: pUpperVal - zCi * paramSe,
      ciHigh: pUpperVal + zCi * paramSe,
    },
    note: "Assumes normality",
  };

  // Box-Cox parametric (only when all working values > 0)
  let boxCox: ReferenceIntervalMethodResult | null = null;
  if (working[0]! > 0) {
    const lambda = optimizeBoxCoxLambda(working);
    const transformed = working.map((v) => boxCoxTransform(v, lambda));
    const { mean: mY, sd: sY } = meanAndSd(transformed);
    const seY = sY * Math.sqrt(1 / n + (zRef * zRef) / (2 * (n - 1)));
    const loY = mY - zRef * sY;
    const hiY = mY + zRef * sY;

    const loVal = boxCoxInverse(loY, lambda);
    const hiVal = boxCoxInverse(hiY, lambda);
    if (loVal !== null && hiVal !== null) {
      boxCox = {
        method: "Box-Cox Parametric",
        lambda,
        lower: {
          value: loVal,
          ciLow: boxCoxInverse(loY - zCi * seY, lambda),
          ciHigh: boxCoxInverse(loY + zCi * seY, lambda),
        },
        upper: {
          value: hiVal,
          ciLow: boxCoxInverse(hiY - zCi * seY, lambda),
          ciHigh: boxCoxInverse(hiY + zCi * seY, lambda),
        },
        note: `λ = ${lambda.toFixed(3)}`,
      };
    }
  } else {
    warnings.push("Box-Cox skipped because dataset contains zero or negative values.");
  }

  const ciPct = Math.round(ciLevel * 100);
  const rows: string[][] = [nonparametric, parametric, ...(boxCox ? [boxCox] : [])].map((m) => [
    m.method,
    fmt(m.lower.value),
    fmtCi(m.lower.ciLow, m.lower.ciHigh),
    fmt(m.upper.value),
    fmtCi(m.upper.ciLow, m.upper.ciHigh),
    m.note,
  ]);

  const table: TableData = {
    columns: ["Method", "Lower Limit", `Lower ${ciPct}% CI`, "Upper Limit", `Upper ${ciPct}% CI`, "Notes"],
    rows,
  };

  return {
    nRaw: sortedRaw.length,
    nUsed: n,
    excludedValues,
    alpha,
    ciLevel,
    mean,
    sd,
    median,
    dixon,
    nonparametric,
    parametric,
    boxCox,
    warnings,
    table,
  };
}
