// Binary Logistic Regression, Odds Ratio & LD50/ED50 Quick Fitter (Roadmap S2-42).
// Clean-room damped Newton-Raphson / IRLS MLE for logit(p) = β0 + β1 * x.
import { centralChiSquareCdf, normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface LogisticRow {
  x: number;
  events: number;
  trials?: number;
}

export interface LogisticQuickOptions {
  alpha?: number;
  xLabel?: string;
  maxIterations?: number;
}

export interface LogisticQuickResult {
  xLabel: string;
  alpha: number;
  totalTrials: number;
  totalEvents: number;
  intercept: number;
  interceptSe: number;
  interceptZ: number;
  interceptP: number;
  interceptCiLow: number;
  interceptCiHigh: number;
  slope: number;
  slopeSe: number;
  slopeZ: number;
  slopeP: number;
  slopeCiLow: number;
  slopeCiHigh: number;
  oddsRatio: number;
  oddsRatioCiLow: number;
  oddsRatioCiHigh: number;
  ld50: number | null;
  ld50CiLow: number | null;
  ld50CiHigh: number | null;
  ld50CiMethod: "fieller" | "unbounded" | null;
  warnings: string[];
  llNull: number;
  llFull: number;
  lrChi2: number;
  lrPValue: number;
  mcFaddenR2: number;
  aic: number;
  accuracy: number;
  converged: boolean;
  iterations: number;
  table: TableData;
}

function sigmoid(eta: number): number {
  if (eta >= 0) {
    const z = Math.exp(-eta);
    return 1 / (1 + z);
  }
  const z = Math.exp(eta);
  return z / (1 + z);
}

function logLikelihood(rows: { x: number; events: number; trials: number }[], b0: number, b1: number): number {
  let ll = 0;
  for (const r of rows) {
    const eta = b0 + b1 * r.x;
    // Numerically stable k*eta - n*log(1 + exp(eta))
    const log1pExp = eta > 0 ? eta + Math.log1p(Math.exp(-eta)) : Math.log1p(Math.exp(eta));
    ll += r.events * eta - r.trials * log1pExp;
  }
  return ll;
}

function twoSidedNormalP(z: number): number {
  if (!Number.isFinite(z)) return 0;
  return Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
}

function fmt(v: number | null, digits = 4): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(digits);
}
function fmtP(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v < 0.0001) return "<0.0001";
  return v.toFixed(4);
}

export function fitLogisticQuick(
  input: LogisticRow[],
  opts: LogisticQuickOptions = {},
): LogisticQuickResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const xLabel = opts.xLabel?.trim() || "X";
  const maxIterations = opts.maxIterations ?? 100;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Significance level alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(input) || input.length === 0) {
    return { error: "Provide at least two observations with distinct predictor values." };
  }

  const rows: { x: number; events: number; trials: number }[] = [];
  const distinctX = new Set<number>();
  let totalTrials = 0;
  let totalEvents = 0;

  for (let i = 0; i < input.length; i++) {
    const row = input[i]!;
    const trials = row.trials ?? 1;
    if (!Number.isFinite(row.x) || !Number.isFinite(row.events) || !Number.isFinite(trials)) {
      return { error: `Row ${i + 1} contains a non-finite value.` };
    }
    if (trials <= 0) {
      return { error: `Row ${i + 1} must have trials > 0.` };
    }
    if (!Number.isInteger(row.events) || !Number.isInteger(trials)) {
      return { error: `Row ${i + 1} events and trials must be whole numbers.` };
    }
    if (row.events < 0 || row.events > trials) {
      return { error: `Row ${i + 1} must satisfy 0 <= events <= trials.` };
    }
    rows.push({ x: row.x, events: row.events, trials });
    distinctX.add(row.x);
    totalTrials += trials;
    totalEvents += row.events;
  }

  if (distinctX.size < 2) {
    return { error: "Need at least two distinct predictor (X) values." };
  }
  if (totalEvents <= 0 || totalEvents >= totalTrials) {
    return { error: "Outcome must contain both events and non-events (0 < total events < total trials)." };
  }

  // Centre/scale X internally so separation guards are unit-invariant (C3):
  // dose in grams vs mg, or X centred near 1000, must not trip absolute caps.
  const xMean = rows.reduce((a, r) => a + r.x * r.trials, 0) / totalTrials;
  const xVar = rows.reduce((a, r) => a + r.trials * (r.x - xMean) ** 2, 0) / totalTrials;
  const xScale = Math.sqrt(xVar) > 0 ? Math.sqrt(xVar) : 1;
  const fitRows = rows.map((r) => ({ x: (r.x - xMean) / xScale, events: r.events, trials: r.trials }));

  const p0 = totalEvents / totalTrials;
  const llNull = totalEvents * Math.log(p0) + (totalTrials - totalEvents) * Math.log(1 - p0);

  // Initialize at null intercept
  let b0 = Math.log(p0 / (1 - p0));
  let b1 = 0;
  let llFull = logLikelihood(fitRows, b0, b1);

  let converged = false;
  let iterations = 0;

  // Damped Newton-Raphson (IRLS)
  let h00 = 0;
  let h01 = 0;
  let h11 = 0;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    let g0 = 0;
    let g1 = 0;
    h00 = 0;
    h01 = 0;
    h11 = 0;

    for (const r of fitRows) {
      const p = sigmoid(b0 + b1 * r.x);
      const diff = r.events - r.trials * p;
      const w = r.trials * p * (1 - p);
      g0 += diff;
      g1 += diff * r.x;
      h00 += w;
      h01 += w * r.x;
      h11 += w * r.x * r.x;
    }

    const det = h00 * h11 - h01 * h01;
    if (!Number.isFinite(det) || det <= 1e-18 * Math.max(1e-300, h00 * h11)) {
      return { error: "Complete or quasi-complete separation detected (singular Fisher information matrix)." };
    }

    const step0 = (h11 * g0 - h01 * g1) / det;
    const step1 = (-h01 * g0 + h00 * g1) / det;

    if (!Number.isFinite(step0) || !Number.isFinite(step1)) {
      return { error: "Numerical overflow during logistic MLE optimization (possible separation)." };
    }

    // Backtracking line search to guarantee monotone log-likelihood ascent
    let frac = 1;
    let nextB0 = b0 + step0;
    let nextB1 = b1 + step1;
    let nextLl = logLikelihood(fitRows, nextB0, nextB1);

    while (frac > 1e-6 && (!Number.isFinite(nextLl) || nextLl < llFull - 1e-10)) {
      frac *= 0.5;
      nextB0 = b0 + frac * step0;
      nextB1 = b1 + frac * step1;
      nextLl = logLikelihood(fitRows, nextB0, nextB1);
    }

    const delta = Math.max(Math.abs(nextB0 - b0), Math.abs(nextB1 - b1));
    b0 = nextB0;
    b1 = nextB1;
    llFull = nextLl;

    // b0/b1 here are in centred/scaled X units, so these caps are unit-invariant.
    if (Math.abs(b1) > 50 || Math.abs(b0) > 50) {
      return { error: "Complete or quasi-complete separation detected (scaled coefficients diverged)." };
    }

    if (delta < 1e-10) {
      converged = true;
      break;
    }
  }

  if (!converged) {
    return { error: "Logistic regression failed to converge (possible complete or quasi-complete separation)." };
  }

  // Recompute Fisher information at final MLE
  h00 = 0;
  h01 = 0;
  h11 = 0;
  let correctTrials = 0;

  for (const r of fitRows) {
    const p = sigmoid(b0 + b1 * r.x);
    const w = r.trials * p * (1 - p);
    h00 += w;
    h01 += w * r.x;
    h11 += w * r.x * r.x;
    correctTrials += p >= 0.5 ? r.events : r.trials - r.events;
  }

  const det = h00 * h11 - h01 * h01;
  if (!Number.isFinite(det) || det <= 1e-18 * Math.max(1e-300, h00 * h11)) {
    return { error: "Complete or quasi-complete separation detected (singular Fisher information matrix)." };
  }

  const vz00 = h11 / det;
  const vz01 = -h01 / det;
  const vz11 = h00 / det;
  // Transform back: slope = c1/xScale, intercept = c0 - c1*xMean/xScale.
  const c0 = b0;
  const c1 = b1;
  b1 = c1 / xScale;
  b0 = c0 - (c1 * xMean) / xScale;
  const v11 = vz11 / (xScale * xScale);
  const v01 = vz01 / xScale - (xMean * vz11) / (xScale * xScale);
  const v00 = vz00 - (2 * xMean * vz01) / xScale + (xMean * xMean * vz11) / (xScale * xScale);

  const interceptSe = Math.sqrt(Math.max(0, v00));
  const slopeSe = Math.sqrt(Math.max(0, v11));

  const zCrit = normalQuantile(1 - alpha / 2);

  const interceptZ = interceptSe > 0 ? b0 / interceptSe : Infinity;
  const interceptP = twoSidedNormalP(interceptZ);
  const interceptCiLow = b0 - zCrit * interceptSe;
  const interceptCiHigh = b0 + zCrit * interceptSe;

  const slopeZ = slopeSe > 0 ? b1 / slopeSe : Infinity;
  const slopeP = twoSidedNormalP(slopeZ);
  const slopeCiLow = b1 - zCrit * slopeSe;
  const slopeCiHigh = b1 + zCrit * slopeSe;

  const oddsRatio = Math.exp(b1);
  const oddsRatioCiLow = Math.exp(slopeCiLow);
  const oddsRatioCiHigh = Math.exp(slopeCiHigh);

  const ld50 = Math.abs(b1) > 1e-12 ? -b0 / b1 : null;
  let ld50CiLow: number | null = null;
  let ld50CiHigh: number | null = null;
  let ld50CiMethod: "fieller" | "unbounded" | null = null;
  const warnings: string[] = [];

  if (ld50 !== null) {
    const z2 = zCrit * zCrit;
    const A = b1 * b1 - z2 * v11;
    const B = b0 * b1 - z2 * v01;
    const C = b0 * b0 - z2 * v00;
    const disc = B * B - A * C;

    if (A > 0 && disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const r1 = (-B - sqrtD) / A;
      const r2 = (-B + sqrtD) / A;
      ld50CiLow = Math.min(r1, r2);
      ld50CiHigh = Math.max(r1, r2);
      ld50CiMethod = "fieller";
    } else {
      // Fieller region is unbounded/exterior when the slope is not significant;
      // a finite delta CI would falsely imply the LD50 is localised (C9).
      ld50CiMethod = "unbounded";
      warnings.push(
        "LD50 confidence interval is unbounded: the slope is not significantly different from 0, so the data cannot localise the LD50.",
      );
    }
  }

  const lrChi2 = Math.max(0, 2 * (llFull - llNull));
  const lrPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(lrChi2, 1)));
  const mcFaddenR2 = llNull < 0 ? 1 - llFull / llNull : 0;
  const aic = 4 - 2 * llFull;
  const accuracy = correctTrials / totalTrials;

  const table: TableData = {
    columns: ["Parameter", "Estimate", "SE", "Wald z", "p-value", "CI Low", "CI High"],
    rows: [
      [
        "Intercept (β0)",
        fmt(b0),
        fmt(interceptSe),
        fmt(interceptZ, 3),
        fmtP(interceptP),
        fmt(interceptCiLow),
        fmt(interceptCiHigh),
      ],
      [`Slope (β1, ${xLabel})`, fmt(b1), fmt(slopeSe), fmt(slopeZ, 3), fmtP(slopeP), fmt(slopeCiLow), fmt(slopeCiHigh)],
      [
        `Odds Ratio (per unit ${xLabel})`,
        fmt(oddsRatio),
        "—",
        fmt(slopeZ, 3),
        fmtP(slopeP),
        fmt(oddsRatioCiLow),
        fmt(oddsRatioCiHigh),
      ],
      [
        `LD50 / ED50 (${ld50CiMethod ?? "n/a"})`,
        fmt(ld50),
        "—",
        "—",
        "—",
        ld50CiMethod === "unbounded" ? "unbounded" : fmt(ld50CiLow),
        ld50CiMethod === "unbounded" ? "unbounded" : fmt(ld50CiHigh),
      ],
    ],
  };

  return {
    xLabel,
    alpha,
    totalTrials,
    totalEvents,
    intercept: b0,
    interceptSe,
    interceptZ,
    interceptP,
    interceptCiLow,
    interceptCiHigh,
    slope: b1,
    slopeSe,
    slopeZ,
    slopeP,
    slopeCiLow,
    slopeCiHigh,
    oddsRatio,
    oddsRatioCiLow,
    oddsRatioCiHigh,
    ld50,
    ld50CiLow,
    ld50CiHigh,
    ld50CiMethod,
    llNull,
    llFull,
    lrChi2,
    lrPValue,
    mcFaddenR2,
    aic,
    accuracy,
    converged,
    iterations,
    warnings,
    table,
  };
}
