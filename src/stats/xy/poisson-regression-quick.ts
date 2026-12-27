// Log-Linear Poisson Rate Regression with Exposure Offset & Overdispersion (Roadmap S2-56).
import { centralChiSquareCdf, lgamma, normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface PoissonRow {
  x: number;
  count: number;
  exposure?: number;
}

export interface PoissonRegressionOptions {
  alpha?: number;
  xLabel?: string;
  maxIterations?: number;
}

export interface PoissonRegressionResult {
  n: number;
  alpha: number;
  intercept: number;
  interceptSe: number;
  interceptP: number;
  slope: number;
  slopeSe: number;
  slopeZ: number;
  slopeP: number;
  irr: number;
  irrCiLow: number;
  irrCiHigh: number;
  llNull: number;
  llFull: number;
  lrChi2: number;
  lrPValue: number;
  aic: number;
  residualDeviance: number;
  pearsonChi2: number;
  dfResidual: number;
  dispersionPhi: number;
  pearsonPValue: number;
  overdispersed: boolean;
  quasiSlopeSe: number;
  quasiSlopeP: number;
  converged: boolean;
  iterations: number;
  table: TableData;
}

function twoSidedNormalP(z: number): number {
  if (!Number.isFinite(z)) return 0;
  return Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
}

function poissonLogLik(
  rows: { x: number; count: number; logExp: number }[],
  b0: number,
  b1: number,
): number {
  let ll = 0;
  for (const r of rows) {
    const eta = r.logExp + b0 + b1 * r.x;
    const mu = Math.exp(Math.min(50, eta));
    ll += r.count * eta - mu - lgamma(r.count + 1);
  }
  return ll;
}

function fmt(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) > 0 && Math.abs(v) < 1e-4) return v.toExponential(2);
  return v.toFixed(digits);
}

export function fitPoissonRegressionQuick(
  input: PoissonRow[],
  opts: PoissonRegressionOptions = {},
): PoissonRegressionResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const xLabel = opts.xLabel?.trim() || "X";
  const maxIterations = opts.maxIterations ?? 100;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(input) || input.length < 3) {
    return { error: "Poisson regression requires at least 3 observations." };
  }

  const rows: { x: number; count: number; exposure: number; logExp: number }[] = [];
  const distinctX = new Set<number>();
  let totalCount = 0;
  let totalExposure = 0;

  for (let i = 0; i < input.length; i++) {
    const r = input[i]!;
    const exp = r.exposure ?? 1;
    if (!Number.isFinite(r.x) || !Number.isFinite(r.count) || !Number.isFinite(exp)) {
      return { error: `Row ${i + 1} contains a non-finite value.` };
    }
    if (r.count < 0) return { error: `Row ${i + 1} count cannot be negative.` };
    if (exp <= 0) return { error: `Row ${i + 1} exposure must be positive.` };
    rows.push({ x: r.x, count: r.count, exposure: exp, logExp: Math.log(exp) });
    distinctX.add(r.x);
    totalCount += r.count;
    totalExposure += exp;
  }

  if (distinctX.size < 2) {
    return { error: "Need at least 2 distinct predictor (X) values." };
  }
  if (totalCount <= 0) {
    return { error: "Total event count must be > 0." };
  }

  let b0 = Math.log(totalCount / totalExposure);
  let b1 = 0;
  const llNull = poissonLogLik(rows, b0, 0);
  let llFull = llNull;

  let converged = false;
  let iterations = 0;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    let g0 = 0;
    let g1 = 0;
    let h00 = 0;
    let h01 = 0;
    let h11 = 0;

    for (const r of rows) {
      const mu = Math.exp(Math.min(50, r.logExp + b0 + b1 * r.x));
      const diff = r.count - mu;
      g0 += diff;
      g1 += diff * r.x;
      h00 += mu;
      h01 += mu * r.x;
      h11 += mu * r.x * r.x;
    }

    const det = h00 * h11 - h01 * h01;
    if (!Number.isFinite(det) || det <= 1e-18) {
      return { error: "Singular Fisher information matrix during Poisson MLE." };
    }
    const s0 = (h11 * g0 - h01 * g1) / det;
    const s1 = (-h01 * g0 + h00 * g1) / det;

    let frac = 1;
    let nextB0 = b0 + s0;
    let nextB1 = b1 + s1;
    let nextLl = poissonLogLik(rows, nextB0, nextB1);

    while (frac > 1e-6 && (!Number.isFinite(nextLl) || nextLl < llFull - 1e-10)) {
      frac *= 0.5;
      nextB0 = b0 + frac * s0;
      nextB1 = b1 + frac * s1;
      nextLl = poissonLogLik(rows, nextB0, nextB1);
    }

    const delta = Math.max(Math.abs(nextB0 - b0), Math.abs(nextB1 - b1));
    b0 = nextB0;
    b1 = nextB1;
    llFull = nextLl;

    if (delta < 1e-10) {
      converged = true;
      break;
    }
  }

  if (!converged) {
    return { error: "Poisson regression failed to converge." };
  }

  let h00 = 0;
  let h01 = 0;
  let h11 = 0;
  let residualDeviance = 0;
  let pearsonChi2 = 0;

  for (const r of rows) {
    const mu = Math.exp(Math.min(50, r.logExp + b0 + b1 * r.x));
    h00 += mu;
    h01 += mu * r.x;
    h11 += mu * r.x * r.x;
    if (r.count > 0) {
      residualDeviance += 2 * (r.count * Math.log(r.count / mu) - (r.count - mu));
    } else {
      residualDeviance += 2 * mu;
    }
    pearsonChi2 += ((r.count - mu) * (r.count - mu)) / mu;
  }
  residualDeviance = Math.max(0, residualDeviance);

  const det = h00 * h11 - h01 * h01;
  const interceptSe = Math.sqrt(Math.max(0, h11 / det));
  const slopeSe = Math.sqrt(Math.max(0, h00 / det));
  const zCrit = normalQuantile(1 - alpha / 2);

  const interceptP = twoSidedNormalP(interceptSe > 0 ? b0 / interceptSe : Infinity);
  const slopeZ = slopeSe > 0 ? b1 / slopeSe : Infinity;
  const slopeP = twoSidedNormalP(slopeZ);

  const irr = Math.exp(b1);
  const irrCiLow = Math.exp(b1 - zCrit * slopeSe);
  const irrCiHigh = Math.exp(b1 + zCrit * slopeSe);

  const lrChi2 = Math.max(0, 2 * (llFull - llNull));
  const lrPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(lrChi2, 1)));
  const aic = 4 - 2 * llFull;

  const dfResidual = rows.length - 2;
  const dispersionPhi = pearsonChi2 / dfResidual;
  const pearsonPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(pearsonChi2, dfResidual)));
  const overdispersed = dispersionPhi > 1.5 && pearsonPValue < alpha;
  const quasiScale = Math.sqrt(Math.max(1, dispersionPhi));
  const quasiSlopeSe = slopeSe * quasiScale;
  const quasiSlopeP = twoSidedNormalP(quasiSlopeSe > 0 ? b1 / quasiSlopeSe : Infinity);

  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: ["Parameter", "Estimate", "SE", "Quasi SE", "p-value", `${ciPct}% CI Low`, `${ciPct}% CI High`],
    rows: [
      [
        "Intercept (β0)",
        fmt(b0),
        fmt(interceptSe),
        fmt(interceptSe * quasiScale),
        fmt(interceptP),
        fmt(b0 - zCrit * interceptSe),
        fmt(b0 + zCrit * interceptSe),
      ],
      [
        `Slope (β1, ${xLabel})`,
        fmt(b1),
        fmt(slopeSe),
        fmt(quasiSlopeSe),
        fmt(slopeP),
        fmt(b1 - zCrit * slopeSe),
        fmt(b1 + zCrit * slopeSe),
      ],
      [
        `IRR (per unit ${xLabel})`,
        fmt(irr),
        "—",
        "—",
        fmt(slopeP),
        fmt(irrCiLow),
        fmt(irrCiHigh),
      ],
    ],
  };

  return {
    n: rows.length,
    alpha,
    intercept: b0,
    interceptSe,
    interceptP,
    slope: b1,
    slopeSe,
    slopeZ,
    slopeP,
    irr,
    irrCiLow,
    irrCiHigh,
    llNull,
    llFull,
    lrChi2,
    lrPValue,
    aic,
    residualDeviance,
    pearsonChi2,
    dfResidual,
    dispersionPhi,
    pearsonPValue,
    overdispersed,
    quasiSlopeSe,
    quasiSlopeP,
    converged,
    iterations,
    table,
  };
}
