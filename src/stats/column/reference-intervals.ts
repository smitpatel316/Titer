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

function exactBinomialOrderCi(sorted: number[], p: number, ciLevel: number): { ciLow: number; ciHigh: number } | null {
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

  // Coverage of [X_(i), X_(j)] is P(i <= K <= j - 1). For each i the minimal
  // feasible j is non-decreasing in i, so a two-pointer scan is O(n) instead
  // of O(n * width) on every keystroke (C17).
  let j = 1;
  for (let i = 1; i < n; i++) {
    if (j < i + 1) j = i + 1;
    while (j <= n && pref[j]! - pref[i]! < ciLevel) j++;
    if (j > n) break;
    const width = j - i;
    const centerDist = Math.abs(0.5 * (i + j) - targetRank);
    if (width < bestWidth || (width === bestWidth && centerDist < bestCenterDist)) {
      bestWidth = width;
      bestCenterDist = centerDist;
      bestLow = i;
      bestHigh = j;
      found = true;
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
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(digits);
}

function fmtCi(ciLow: number | null, ciHigh: number | null): string {
  if (ciLow === null || ciHigh === null) return "—";
  return `[${fmt(ciLow)}, ${fmt(ciHigh)}]`;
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

  if (excludeDixon) {
    // Iterate: remove the more extreme flagged end, then re-screen — a single
    // pass leaves a second outlier (e.g. 200 behind 999) in "cleaned" data,
    // and simultaneous extremes mask each other via the shared range (C7).
    working = [...sortedRaw];
    for (;;) {
      if (working.length <= 20) break;
      const check = computeDixon(working);
      if (!check.lowSuspect && !check.highSuspect) break;
      if (check.highSuspect && (!check.lowSuspect || check.highRatio >= check.lowRatio)) {
        excludedValues.push(working.pop()!);
      } else {
        excludedValues.push(working.shift()!);
      }
    }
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
    warnings.push(`Dixon-Reed flagged low extreme ${fmt(dixon.lowValue)} (D/R=${dixon.lowRatio.toFixed(2)}).`);
  }
  if (dixon.highSuspect) {
    warnings.push(`Dixon-Reed flagged high extreme ${fmt(dixon.highValue)} (D/R=${dixon.highRatio.toFixed(2)}).`);
  }
  if (excludedValues.length > 0) {
    warnings.push(
      `Dixon-Reed iteratively excluded ${excludedValues.length} value(s): ${excludedValues.map((v) => fmt(v)).join(", ")}.`,
    );
  }

  // Nonparametric (CLSI EP28-A3c)
  const pLow = alpha / 2;
  const pHigh = 1 - alpha / 2;
  const npLower = interpolatePercentile(working, pLow);
  const npUpper = interpolatePercentile(working, pHigh);
  const npLowCi = exactBinomialOrderCi(working, pLow, ciLevel);
  const npHighCi = exactBinomialOrderCi(working, pHigh, ciLevel);
  if (n < 120) {
    warnings.push(
      "n < 120: CLSI EP28-A3c recommends n >= 120 for nonparametric CIs; prefer parametric/Box-Cox limits at this n.",
    );
  } else if (!npLowCi || !npHighCi) {
    warnings.push("Exact binomial CI unavailable at the requested CI level for this n; limits shown without CIs.");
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
    note:
      n < 120
        ? "n < 120 (CI omitted)"
        : npLowCi && npHighCi
          ? "Exact binomial CI"
          : "Exact binomial CI unavailable at requested level (max attainable coverage below CI level)",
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
    if (loVal === null || hiVal === null) {
      warnings.push(
        `Box-Cox limits unavailable: inverse transform undefined at λ=${lambda.toFixed(3)} (limit outside transform domain).`,
      );
    }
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
