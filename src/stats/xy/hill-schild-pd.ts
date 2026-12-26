// Pharmacodynamics Suite: Cheng-Prusoff Ki, Schild pA2 & Hill Cooperativity (Roadmap S2-46).
import { centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type ConcUnit = "nM" | "uM" | "M";

const UNIT_TO_MOLAR: Record<ConcUnit, number> = {
  nM: 1e-9,
  uM: 1e-6,
  M: 1,
};

export interface ChengPrusoffInput {
  ic50: number;
  ligandConc: number;
  kd: number;
  enzymeConc?: number;
  unit?: ConcUnit;
}

export interface ChengPrusoffResult {
  ki: number;
  pKi: number;
  ic50Effective: number;
  chengPrusoffFactor: number;
  unit: ConcUnit;
  table: TableData;
}

export function computeChengPrusoffKi(
  input: ChengPrusoffInput,
): ChengPrusoffResult | { error: string } {
  const enzymeConc = input.enzymeConc ?? 0;
  const unit: ConcUnit = input.unit ?? "nM";

  if (
    !Number.isFinite(input.ic50) ||
    !Number.isFinite(input.ligandConc) ||
    !Number.isFinite(input.kd) ||
    !Number.isFinite(enzymeConc)
  ) {
    return { error: "All Cheng-Prusoff inputs must be finite numbers." };
  }
  if (input.ic50 <= 0) return { error: "IC50 must be greater than 0." };
  if (input.ligandConc < 0) return { error: "Ligand/substrate concentration cannot be negative." };
  if (input.kd <= 0) return { error: "Kd / Km must be greater than 0." };
  if (enzymeConc < 0) return { error: "Enzyme concentration cannot be negative." };

  const ic50Effective = input.ic50 - enzymeConc / 2;
  if (ic50Effective <= 0) {
    return {
      error: "Tight-binding regime: IC50 must exceed [E]/2 for Morrison-corrected Cheng-Prusoff Ki.",
    };
  }

  const chengPrusoffFactor = 1 + input.ligandConc / input.kd;
  const ki = ic50Effective / chengPrusoffFactor;
  const kiMolar = ki * UNIT_TO_MOLAR[unit];
  const pKi = -Math.log10(kiMolar);

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Input IC50", input.ic50.toFixed(3), unit],
      ["Effective IC50 (IC50 - [E]/2)", ic50Effective.toFixed(3), unit],
      ["Cheng-Prusoff Factor (1 + [L]/Kd)", chengPrusoffFactor.toFixed(3), "—"],
      ["Inhibition Constant (Ki)", ki.toFixed(3), unit],
      ["pKi (-log10 Ki [M])", pKi.toFixed(3), "—"],
    ],
  };

  return {
    ki,
    pKi,
    ic50Effective,
    chengPrusoffFactor,
    unit,
    table,
  };
}

function olsLinear(xs: number[], ys: number[], alpha: number) {
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 1e-18) return null;
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const sse = Math.max(0, syy - slope * sxy);
  const df = n - 2;
  const msError = sse / df;
  const slopeSe = Math.sqrt(Math.max(0, msError / sxx));
  const rSquared = syy > 0 ? Math.max(0, 1 - sse / syy) : 1;
  const tCrit = centralTQuantile(1 - alpha / 2, df);
  return {
    n,
    df,
    meanX,
    meanY,
    slope,
    intercept,
    slopeSe,
    slopeCiLow: slope - tCrit * slopeSe,
    slopeCiHigh: slope + tCrit * slopeSe,
    rSquared,
  };
}

export interface SchildPoint {
  antagonistMolar: number;
  doseRatio: number;
}

export interface SchildResult {
  n: number;
  slope: number;
  slopeSe: number;
  slopeCiLow: number;
  slopeCiHigh: number;
  intercept: number;
  rSquared: number;
  slopeUnityP: number;
  consistentWithCompetitive: boolean;
  pA2: number | null;
  pKbConstrained: number;
  kbNanomolar: number;
  table: TableData;
}

export function fitSchildRegression(
  points: SchildPoint[],
  opts: { alpha?: number } = {},
): SchildResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(points) || points.length < 3) {
    return { error: "Schild regression requires at least 3 antagonist concentration points." };
  }

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!Number.isFinite(p.antagonistMolar) || !Number.isFinite(p.doseRatio)) {
      return { error: `Point ${i + 1} contains a non-finite value.` };
    }
    if (p.antagonistMolar <= 0) {
      return { error: `Point ${i + 1} antagonist concentration must be > 0.` };
    }
    if (p.doseRatio <= 1) {
      return { error: `Point ${i + 1} dose ratio (DR) must be strictly > 1.` };
    }
    xs.push(Math.log10(p.antagonistMolar));
    ys.push(Math.log10(p.doseRatio - 1));
  }

  const fit = olsLinear(xs, ys, alpha);
  if (!fit) {
    return { error: "Need at least two distinct antagonist concentrations." };
  }

  const tUnity =
    fit.slopeSe > 1e-12
      ? (fit.slope - 1) / fit.slopeSe
      : Math.abs(fit.slope - 1) < 1e-9
        ? 0
        : Infinity;
  const slopeUnityP = Number.isFinite(tUnity)
    ? Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(tUnity), fit.df))))
    : 0;
  const consistentWithCompetitive = slopeUnityP >= alpha;

  const pA2 = Math.abs(fit.slope) > 1e-12 ? fit.intercept / fit.slope : null;
  const pKbConstrained = fit.meanY - fit.meanX;
  const kbNanomolar = Math.pow(10, -pKbConstrained) * 1e9;

  const table: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Schild Slope", fit.slope.toFixed(3), `SE ${fit.slopeSe.toFixed(3)}`],
      ["pA2 (x-intercept negated)", pA2 !== null ? pA2.toFixed(3) : "—", "Unconstrained"],
      ["pKB (constrained slope=1)", pKbConstrained.toFixed(3), `KB = ${kbNanomolar.toFixed(2)} nM`],
      ["Slope = 1 Test (p-value)", slopeUnityP.toFixed(4), consistentWithCompetitive ? "Competitive" : "Non-competitive"],
      ["R²", fit.rSquared.toFixed(4), `n = ${fit.n}`],
    ],
  };

  return {
    n: fit.n,
    slope: fit.slope,
    slopeSe: fit.slopeSe,
    slopeCiLow: fit.slopeCiLow,
    slopeCiHigh: fit.slopeCiHigh,
    intercept: fit.intercept,
    rSquared: fit.rSquared,
    slopeUnityP,
    consistentWithCompetitive,
    pA2,
    pKbConstrained,
    kbNanomolar,
    table,
  };
}

export interface HillPoint {
  ligandConc: number;
  fractionalOccupancy: number;
}

export interface HillResult {
  n: number;
  hillCoeff: number;
  hillSe: number;
  hillCiLow: number;
  hillCiHigh: number;
  kHalf: number | null;
  rSquared: number;
  cooperativity: "Positive cooperativity" | "Negative cooperativity" | "Non-cooperative";
  table: TableData;
}

export function fitHillCooperativity(
  points: HillPoint[],
  opts: { alpha?: number } = {},
): HillResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(points) || points.length < 3) {
    return { error: "Hill analysis requires at least 3 data points." };
  }

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!Number.isFinite(p.ligandConc) || !Number.isFinite(p.fractionalOccupancy)) {
      return { error: `Point ${i + 1} contains a non-finite value.` };
    }
    if (p.ligandConc <= 0) {
      return { error: `Point ${i + 1} ligand concentration must be > 0.` };
    }
    if (p.fractionalOccupancy <= 0 || p.fractionalOccupancy >= 1) {
      return { error: `Point ${i + 1} fractional occupancy (θ) must be strictly between 0 and 1.` };
    }
    xs.push(Math.log10(p.ligandConc));
    ys.push(Math.log10(p.fractionalOccupancy / (1 - p.fractionalOccupancy)));
  }

  const fit = olsLinear(xs, ys, alpha);
  if (!fit) {
    return { error: "Need at least two distinct ligand concentrations." };
  }

  const kHalf = Math.abs(fit.slope) > 1e-12 ? Math.pow(10, -fit.intercept / fit.slope) : null;
  let cooperativity: HillResult["cooperativity"];
  if (fit.slopeCiLow > 1) {
    cooperativity = "Positive cooperativity";
  } else if (fit.slopeCiHigh < 1) {
    cooperativity = "Negative cooperativity";
  } else {
    cooperativity = "Non-cooperative";
  }

  const table: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Hill Coefficient (nH)", fit.slope.toFixed(3), `SE ${fit.slopeSe.toFixed(3)}`],
      ["K0.5 (half-max [L])", kHalf !== null ? kHalf.toFixed(3) : "—", "Same units as [L]"],
      ["Cooperativity", cooperativity, `${Math.round((1 - alpha) * 100)}% CI [${fit.slopeCiLow.toFixed(2)}, ${fit.slopeCiHigh.toFixed(2)}]`],
      ["R²", fit.rSquared.toFixed(4), `n = ${fit.n}`],
    ],
  };

  return {
    n: fit.n,
    hillCoeff: fit.slope,
    hillSe: fit.slopeSe,
    hillCiLow: fit.slopeCiLow,
    hillCiHigh: fit.slopeCiHigh,
    kHalf,
    rSquared: fit.rSquared,
    cooperativity,
    table,
  };
}
