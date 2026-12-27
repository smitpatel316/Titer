// Pharmacodynamics Suite: Cheng-Prusoff Ki, Schild pA2 & Hill Cooperativity (Roadmap S2-46).
import { centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type ConcUnit = "nM" | "uM" | "M";

const UNIT_TO_MOLAR: Record<ConcUnit, number> = {
  nM: 1e-9,
  uM: 1e-6,
  M: 1,
};

function fmtSig(v: number | null, digits = 3): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(digits);
}
function fmtP(v: number): string {
  if (!Number.isFinite(v)) return "—";
  return v < 0.0001 ? "<0.0001" : v.toFixed(4);
}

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

export function computeChengPrusoffKi(input: ChengPrusoffInput): ChengPrusoffResult | { error: string } {
  const enzymeConc = input.enzymeConc ?? 0;
  const unit: ConcUnit = input.unit ?? "nM";
  if (!(unit in UNIT_TO_MOLAR)) {
    return { error: `Unknown concentration unit "${String(unit)}"; use nM, uM, or M.` };
  }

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
      ["Input IC50", fmtSig(input.ic50), unit],
      ["Effective IC50 (IC50 - [E]/2)", fmtSig(ic50Effective), unit],
      ["Cheng-Prusoff Factor (1 + [L]/Kd)", chengPrusoffFactor.toFixed(3), "—"],
      ["Inhibition Constant (Ki)", fmtSig(ki), unit],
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
  const rSquared = syy > 0 ? Math.max(0, 1 - sse / syy) : null;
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
  rSquared: number | null;
  slopeUnityP: number;
  consistentWithCompetitive: boolean;
  verdict: string;
  warnings: string[];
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

  const warnings: string[] = [];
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
      // DR = 1 is a legitimate no-shift point but log10(DR-1) is undefined:
      // drop it with a warning instead of failing the whole fit (C16).
      warnings.push(`Point ${i + 1} dropped: dose ratio ${p.doseRatio} <= 1 has no Schild ordinate.`);
      continue;
    }
    xs.push(Math.log10(p.antagonistMolar));
    ys.push(Math.log10(p.doseRatio - 1));
  }

  if (xs.length < 3) {
    return { error: "Schild regression needs at least 3 points with dose ratio > 1." };
  }
  const fit = olsLinear(xs, ys, alpha);
  if (!fit) {
    return { error: "Need at least two distinct antagonist concentrations." };
  }

  const tUnity = fit.slopeSe > 1e-12 ? (fit.slope - 1) / fit.slopeSe : Math.abs(fit.slope - 1) < 1e-9 ? 0 : Infinity;
  const slopeUnityP = Number.isFinite(tUnity)
    ? Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(tUnity), fit.df))))
    : 0;
  const consistentWithCompetitive = slopeUnityP >= alpha && fit.slope > 0;
  // Failing to reject slope=1 is not proof of competitive antagonism, and a
  // non-positive / significantly non-unity slope makes pA2 uninterpretable (C8).
  const verdict =
    fit.slope <= 0
      ? `Inconclusive: Schild slope ${fit.slope.toFixed(3)} <= 0 — no competitive-antagonism interpretation`
      : slopeUnityP < alpha
        ? `Slope significantly different from 1 (p=${fmtP(slopeUnityP)}) — not simple competitive antagonism`
        : `Slope not significantly different from 1 (p=${fmtP(slopeUnityP)}, n=${fit.n}); consistent with, not proof of, competitive antagonism`;
  const pA2 = fit.slope > 1e-12 && slopeUnityP >= alpha ? fit.intercept / fit.slope : null;
  if (pA2 === null) {
    warnings.push("pA2 suppressed: slope is non-positive or significantly different from 1; see constrained pKB.");
  }
  const pKbConstrained = fit.meanY - fit.meanX;
  const kbNanomolar = Math.pow(10, -pKbConstrained) * 1e9;

  const table: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Schild Slope", fit.slope.toFixed(3), `SE ${fit.slopeSe.toFixed(3)}`],
      [
        "pA2 (x-intercept negated)",
        pA2 !== null ? pA2.toFixed(3) : "—",
        pA2 !== null ? "Unconstrained" : "Suppressed — see verdict",
      ],
      ["pKB (constrained slope=1)", pKbConstrained.toFixed(3), `KB = ${fmtSig(kbNanomolar, 2)} nM`],
      ["Slope = 1 Test (p-value)", fmtP(slopeUnityP), verdict],
      ["R²", fit.rSquared !== null ? fit.rSquared.toFixed(4) : "—", `n = ${fit.n}`],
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
    verdict,
    warnings,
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
  rSquared: number | null;
  cooperativity:
    | "Positive cooperativity"
    | "Negative cooperativity"
    | "Non-cooperative"
    | "Inconclusive (no binding signal)"
    | "Inverted / decreasing occupancy";
  verdict: string;
  warnings: string[];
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

  const warnings: string[] = [];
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
    if (p.fractionalOccupancy < 0 || p.fractionalOccupancy > 1) {
      return { error: `Point ${i + 1} fractional occupancy (θ) must be between 0 and 1.` };
    }
    if (p.fractionalOccupancy === 0 || p.fractionalOccupancy === 1) {
      // Saturated / empty points have no finite logit: drop with warning (C16).
      warnings.push(`Point ${i + 1} dropped: θ = ${p.fractionalOccupancy} has no finite logit.`);
      continue;
    }
    xs.push(Math.log10(p.ligandConc));
    ys.push(Math.log10(p.fractionalOccupancy / (1 - p.fractionalOccupancy)));
  }

  if (xs.length < 3) {
    return { error: "Hill analysis needs at least 3 points with 0 < θ < 1." };
  }
  const fit = olsLinear(xs, ys, alpha);
  if (!fit) {
    return { error: "Need at least two distinct ligand concentrations." };
  }

  const kHalf = fit.slope > 1e-12 ? Math.pow(10, -fit.intercept / fit.slope) : null;
  let cooperativity: HillResult["cooperativity"];
  let verdict: string;
  if (fit.rSquared === null || fit.slope === 0) {
    cooperativity = "Inconclusive (no binding signal)";
    verdict = "Occupancy does not vary with [L] — no cooperativity interpretation.";
  } else if (fit.slope < 0) {
    cooperativity = "Inverted / decreasing occupancy";
    verdict =
      "Negative Hill slope: occupancy falls as [L] rises (inverted assay / displacement), not negative cooperativity.";
  } else if (fit.slopeCiLow > 1) {
    cooperativity = "Positive cooperativity";
    verdict = "Hill CI entirely above 1.";
  } else if (fit.slopeCiHigh < 1) {
    cooperativity = "Negative cooperativity";
    verdict = "Hill CI entirely below 1 (and slope positive).";
  } else {
    cooperativity = "Non-cooperative";
    verdict = `Hill CI includes 1 (n=${fit.n}); consistent with, not proof of, non-cooperative binding.`;
  }

  const table: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Hill Coefficient (nH)", fit.slope.toFixed(3), `SE ${fit.slopeSe.toFixed(3)}`],
      ["K0.5 (half-max [L])", fmtSig(kHalf), "Same units as [L]"],
      ["Cooperativity", cooperativity, verdict],
      [
        "Hill CI",
        `[${fit.slopeCiLow.toFixed(2)}, ${fit.slopeCiHigh.toFixed(2)}]`,
        `${Math.round((1 - alpha) * 100)}% CI`,
      ],
      ["R²", fit.rSquared !== null ? fit.rSquared.toFixed(4) : "—", `n = ${fit.n}`],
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
    verdict,
    warnings,
    table,
  };
}
