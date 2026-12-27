// Finney Probit Dose-Mortality Analysis: LD10/LD50/LD90, Abbott & Fieller CIs (Roadmap S2-59).
import {
  centralChiSquareCdf,
  centralTQuantile,
  normalCdf,
  normalPdf,
  normalQuantile,
} from "../distributions";
import type { TableData } from "../../store/types";

export interface ProbitDoseRow {
  dose: number;
  dead: number;
  total: number;
}

export interface ProbitOptions {
  controlMortality?: number;
  alpha?: number;
  maxIterations?: number;
}

export interface ProbitQuantileEst {
  quantile: number;
  logDose: number;
  dose: number;
  ciLow: number;
  ciHigh: number;
  ciMethod: "fieller" | "delta";
}

export interface ProbitLd50Result {
  intercept: number;
  slope: number;
  interceptSe: number;
  slopeSe: number;
  controlMortality: number;
  pearsonChi2: number;
  dfResidual: number;
  heterogeneityP: number;
  heterogeneityFactor: number;
  ld10: ProbitQuantileEst;
  ld50: ProbitQuantileEst;
  ld90: ProbitQuantileEst;
  iterations: number;
  table: TableData;
}

function logLik(
  rows: { x: number; dead: number; total: number }[],
  a: number,
  b: number,
  c: number,
): number {
  let ll = 0;
  for (const r of rows) {
    const phi = normalCdf(a + b * r.x);
    const p = Math.max(1e-12, Math.min(1 - 1e-12, c + (1 - c) * phi));
    ll += r.dead * Math.log(p) + (r.total - r.dead) * Math.log(1 - p);
  }
  return ll;
}

export function fitProbitLd50(
  input: ProbitDoseRow[],
  opts: ProbitOptions = {},
): ProbitLd50Result | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const c = opts.controlMortality ?? 0;
  const maxIterations = opts.maxIterations ?? 100;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(c) || c < 0 || c >= 0.5) {
    return { error: "Control mortality (Abbott correction) must be in [0, 0.5)." };
  }
  if (!Array.isArray(input) || input.length < 3) {
    return { error: "Probit analysis requires at least 3 dose levels." };
  }

  const rows: { x: number; dead: number; total: number }[] = [];
  const distinctX = new Set<number>();
  let totalDead = 0;
  let totalSubjects = 0;

  for (let i = 0; i < input.length; i++) {
    const r = input[i]!;
    if (!Number.isFinite(r.dose) || !Number.isFinite(r.dead) || !Number.isFinite(r.total)) {
      return { error: `Row ${i + 1} contains a non-finite value.` };
    }
    if (r.dose <= 0) return { error: `Row ${i + 1} dose must be > 0.` };
    if (r.total <= 0) return { error: `Row ${i + 1} total subjects must be > 0.` };
    if (r.dead < 0 || r.dead > r.total) {
      return { error: `Row ${i + 1} must satisfy 0 <= dead <= total.` };
    }
    const x = Math.log10(r.dose);
    rows.push({ x, dead: r.dead, total: r.total });
    distinctX.add(x);
    totalDead += r.dead;
    totalSubjects += r.total;
  }

  if (distinctX.size < 3) {
    return { error: "Need at least 3 distinct positive doses for Probit regression." };
  }
  if (totalDead <= 0 || totalDead >= totalSubjects) {
    return { error: "Mortality must contain both deaths and survivors." };
  }

  // Empirical init via clamped probits
  const pMean = Math.max(0.05, Math.min(0.95, (totalDead / totalSubjects - c) / (1 - c)));
  let a = normalQuantile(pMean);
  let b = 0.5;
  let ll = logLik(rows, a, b, c);
  let converged = false;
  let iterations = 0;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    let g0 = 0;
    let g1 = 0;
    let i00 = 0;
    let i01 = 0;
    let i11 = 0;

    for (const r of rows) {
      const eta = a + b * r.x;
      const phi = normalCdf(eta);
      const pdf = normalPdf(eta, 0, 1);
      const p = Math.max(1e-12, Math.min(1 - 1e-12, c + (1 - c) * phi));
      const dpdEta = (1 - c) * pdf;
      const w = (r.total * dpdEta * dpdEta) / (p * (1 - p));
      const scoreMul = ((r.dead - r.total * p) * dpdEta) / (p * (1 - p));
      g0 += scoreMul;
      g1 += scoreMul * r.x;
      i00 += w;
      i01 += w * r.x;
      i11 += w * r.x * r.x;
    }

    const det = i00 * i11 - i01 * i01;
    if (!Number.isFinite(det) || det <= 1e-18) {
      return { error: "Complete or quasi-complete separation detected (singular Fisher information)." };
    }

    const s0 = (i11 * g0 - i01 * g1) / det;
    const s1 = (-i01 * g0 + i00 * g1) / det;

    let frac = 1;
    let nextA = a + s0;
    let nextB = b + s1;
    let nextLl = logLik(rows, nextA, nextB, c);
    while (frac > 1e-6 && (!Number.isFinite(nextLl) || nextLl < ll - 1e-10)) {
      frac *= 0.5;
      nextA = a + frac * s0;
      nextB = b + frac * s1;
      nextLl = logLik(rows, nextA, nextB, c);
    }

    const delta = Math.max(Math.abs(nextA - a), Math.abs(nextB - b));
    a = nextA;
    b = nextB;
    ll = nextLl;

    if (Math.abs(b) > 50 || Math.abs(a) > 1e3) {
      return { error: "Complete or quasi-complete separation detected (|slope| > 50)." };
    }
    if (delta < 1e-10) {
      converged = true;
      break;
    }
  }

  if (!converged || Math.abs(b) < 1e-9) {
    return { error: "Probit MLE failed to converge cleanly (possible separation or flat response)." };
  }

  let i00 = 0;
  let i01 = 0;
  let i11 = 0;
  let pearsonChi2 = 0;
  for (const r of rows) {
    const eta = a + b * r.x;
    const phi = normalCdf(eta);
    const pdf = normalPdf(eta, 0, 1);
    const p = Math.max(1e-12, Math.min(1 - 1e-12, c + (1 - c) * phi));
    const dpdEta = (1 - c) * pdf;
    const w = (r.total * dpdEta * dpdEta) / (p * (1 - p));
    i00 += w;
    i01 += w * r.x;
    i11 += w * r.x * r.x;
    pearsonChi2 += ((r.dead - r.total * p) * (r.dead - r.total * p)) / (r.total * p * (1 - p));
  }

  const det = i00 * i11 - i01 * i01;
  const dfResidual = rows.length - 2;
  const heterogeneityP = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(pearsonChi2, dfResidual)));
  const h = pearsonChi2 / dfResidual > 1 && heterogeneityP < 0.15 ? pearsonChi2 / dfResidual : 1;

  const v00 = (h * i11) / det;
  const v01 = (-h * i01) / det;
  const v11 = (h * i00) / det;
  const interceptSe = Math.sqrt(Math.max(0, v00));
  const slopeSe = Math.sqrt(Math.max(0, v11));
  const crit = h > 1 ? centralTQuantile(1 - alpha / 2, dfResidual) : normalQuantile(1 - alpha / 2);

  const estQuantile = (q: number): ProbitQuantileEst => {
    const zq = normalQuantile(q);
    const logDose = (zq - a) / b;
    const dose = Math.pow(10, logDose);
    const aShift = a - zq;
    const c2 = crit * crit;
    const A = b * b - c2 * v11;
    const B = aShift * b - c2 * v01;
    const C = aShift * aShift - c2 * v00;
    const disc = B * B - A * C;

    let ciLowLog: number;
    let ciHighLog: number;
    let ciMethod: "fieller" | "delta";
    if (A > 0 && disc >= 0) {
      const sd = Math.sqrt(disc);
      const r1 = (-B - sd) / A;
      const r2 = (-B + sd) / A;
      ciLowLog = Math.min(r1, r2);
      ciHighLog = Math.max(r1, r2);
      ciMethod = "fieller";
    } else {
      const seX = Math.sqrt(Math.max(0, (v00 + 2 * logDose * v01 + logDose * logDose * v11) / (b * b)));
      ciLowLog = logDose - crit * seX;
      ciHighLog = logDose + crit * seX;
      ciMethod = "delta";
    }

    return {
      quantile: q,
      logDose,
      dose,
      ciLow: Math.pow(10, ciLowLog),
      ciHigh: Math.pow(10, ciHighLog),
      ciMethod,
    };
  };

  const ld10 = estQuantile(0.1);
  const ld50 = estQuantile(0.5);
  const ld90 = estQuantile(0.9);
  const ciPct = Math.round((1 - alpha) * 100);

  const table: TableData = {
    columns: ["Quantile", "log10(Dose)", "Dose (LD/LC)", `${ciPct}% CI Low`, `${ciPct}% CI High`, "CI Method"],
    rows: [ld10, ld50, ld90].map((e) => [
      c > 0 ? `LD${Math.round(e.quantile * 100)} (Abbott-corrected)` : `LD${Math.round(e.quantile * 100)}`,
      e.logDose.toFixed(3),
      e.dose.toFixed(2),
      e.ciLow.toFixed(2),
      e.ciHigh.toFixed(2),
      e.ciMethod,
    ]),
  };

  return {
    intercept: a,
    slope: b,
    interceptSe,
    slopeSe,
    controlMortality: c,
    pearsonChi2,
    dfResidual,
    heterogeneityP,
    heterogeneityFactor: h,
    ld10,
    ld50,
    ld90,
    iterations,
    table,
  };
}
