// Correlation Comparison (Williams/Steiger, Fisher z/Zou CI) & Attenuation Suite (Roadmap S2-84).
import { centralTCdf, normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface DependentCorrelationSuccess {
  ok: true;
  diff: number;
  detR: number;
  df: number;
  tWilliams: number;
  pWilliams: number;
  zSteiger: number;
  pSteiger: number;
  significant: boolean;
  tableData: TableData;
}

export function compareDependentCorrelations(input: {
  r12: number;
  r13: number;
  r23: number;
  n: number;
  alpha?: number;
}): DependentCorrelationSuccess | CalcError {
  const { r12, r13, r23, n, alpha = 0.05 } = input;
  if (
    !Number.isFinite(r12) || !Number.isFinite(r13) || !Number.isFinite(r23) ||
    Math.abs(r12) >= 1 || Math.abs(r13) >= 1 || Math.abs(r23) >= 1
  ) {
    return { ok: false, error: "Correlations r12, r13, and r23 must be strictly between -1 and 1." };
  }
  if (!Number.isInteger(n) || n < 4) {
    return { ok: false, error: "Sample size n must be an integer >= 4." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  const detR = 1 - r12 * r12 - r13 * r13 - r23 * r23 + 2 * r12 * r13 * r23;
  if (detR <= 1e-10) {
    return { ok: false, error: "Correlation matrix is not positive definite (determinant <= 0)." };
  }

  const diff = r12 - r13;
  const rBar = 0.5 * (r12 + r13);
  const df = n - 3;

  const denomW = 2 * ((n - 1) / df) * detR + rBar * rBar * (1 - r23) ** 3;
  const tWilliams = denomW > 1e-15 ? diff * Math.sqrt(((n - 1) * (1 + r23)) / denomW) : 0;
  const pWilliams = Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tWilliams), df))));

  const oneMinusRBar2 = Math.max(1e-12, 1 - rBar * rBar);
  const f = Math.min(1, (1 - r23) / (2 * oneMinusRBar2));
  const h = (1 - f * rBar * rBar) / oneMinusRBar2;
  const zDenom = Math.sqrt(Math.max(1e-12, 2 * (1 - r23) * h));
  const zSteiger = ((Math.atanh(r12) - Math.atanh(r13)) * Math.sqrt(df)) / zDenom;
  const pSteiger = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zSteiger)))));

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const significant = pWilliams < alpha;
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Difference (r₁₂ − r₁₃)", diff.toFixed(4), `n = ${n}, r₂₃ = ${r23.toFixed(3)}`],
      ["Matrix Determinant |R|", detR.toFixed(5), "Positive definite"],
      ["Williams' T₂", tWilliams.toFixed(3), `df = ${df}, p = ${fmtP(pWilliams)}`],
      ["Steiger's Z₁*", zSteiger.toFixed(3), `p = ${fmtP(pSteiger)}`],
      ["Decision (Williams)", significant ? `Significant (p < ${alpha})` : `Not significant (p >= ${alpha})`, `α = ${alpha}`],
    ],
  };

  return {
    ok: true,
    diff,
    detR,
    df,
    tWilliams,
    pWilliams,
    zSteiger,
    pSteiger,
    significant,
    tableData,
  };
}

export interface IndependentCorrelationSuccess {
  ok: true;
  diff: number;
  zStat: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  significant: boolean;
  tableData: TableData;
}

export function compareIndependentCorrelations(input: {
  r1: number;
  n1: number;
  r2: number;
  n2: number;
  alpha?: number;
}): IndependentCorrelationSuccess | CalcError {
  const { r1, n1, r2, n2, alpha = 0.05 } = input;
  if (!Number.isFinite(r1) || !Number.isFinite(r2) || Math.abs(r1) >= 1 || Math.abs(r2) >= 1) {
    return { ok: false, error: "Correlations r1 and r2 must be strictly between -1 and 1." };
  }
  if (!Number.isInteger(n1) || n1 < 4 || !Number.isInteger(n2) || n2 < 4) {
    return { ok: false, error: "Sample sizes n1 and n2 must be integers >= 4." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  const diff = r1 - r2;
  const se1 = 1 / Math.sqrt(n1 - 3);
  const se2 = 1 / Math.sqrt(n2 - 3);
  const zStat = (Math.atanh(r1) - Math.atanh(r2)) / Math.sqrt(se1 * se1 + se2 * se2);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));

  // Zou (2007) asymptotic confidence interval for r1 - r2
  const zCrit = normalQuantile(1 - alpha / 2);
  const l1 = Math.tanh(Math.atanh(r1) - zCrit * se1);
  const u1 = Math.tanh(Math.atanh(r1) + zCrit * se1);
  const l2 = Math.tanh(Math.atanh(r2) - zCrit * se2);
  const u2 = Math.tanh(Math.atanh(r2) + zCrit * se2);
  const ciLow = diff - Math.sqrt((r1 - l1) ** 2 + (u2 - r2) ** 2);
  const ciHigh = diff + Math.sqrt((u1 - r1) ** 2 + (r2 - l2) ** 2);
  const significant = pValue < alpha;

  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Difference (r₁ − r₂)", diff.toFixed(4), `n₁ = ${n1}, n₂ = ${n2}`],
      ["Fisher's z", zStat.toFixed(3), `p = ${fmtP}`],
      [`Zou ${((1 - alpha) * 100).toFixed(0)}% CI`, `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, "Asymmetric Fisher-based CI"],
      ["Decision", significant ? `Significant (p < ${alpha})` : `Not significant (p >= ${alpha})`, `α = ${alpha}`],
    ],
  };

  return {
    ok: true,
    diff,
    zStat,
    pValue,
    ciLow,
    ciHigh,
    significant,
    tableData,
  };
}

export interface AttenuationSuccess {
  ok: true;
  rObs: number;
  rCorrected: number;
  rClamped: number;
  exceedsUnity: boolean;
  attenuationFactor: number;
  tableData: TableData;
}

export function correctAttenuation(input: {
  rObs: number;
  relX: number;
  relY: number;
}): AttenuationSuccess | CalcError {
  const { rObs, relX, relY } = input;
  if (!Number.isFinite(rObs) || Math.abs(rObs) > 1) {
    return { ok: false, error: "Observed correlation must be between -1 and 1." };
  }
  if (!Number.isFinite(relX) || relX <= 0 || relX > 1 || !Number.isFinite(relY) || relY <= 0 || relY > 1) {
    return { ok: false, error: "Reliabilities relX and relY must be in (0, 1]." };
  }

  const attenuationFactor = Math.sqrt(relX * relY);
  const rCorrected = rObs / attenuationFactor;
  const exceedsUnity = Math.abs(rCorrected) > 1;
  const rClamped = Math.max(-1, Math.min(1, rCorrected));

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Observed r", rObs.toFixed(4), `Rel(X) = ${relX.toFixed(3)}, Rel(Y) = ${relY.toFixed(3)}`],
      ["Attenuation Factor", attenuationFactor.toFixed(4), "√(Rel(X) · Rel(Y))"],
      ["Disattenuated r*", rCorrected.toFixed(4), exceedsUnity ? "Exceeds ±1 (sampling/reliability noise)" : "Within [-1, 1]"],
      ["Clamped r*", rClamped.toFixed(4), "Bounded to [-1, 1]"],
    ],
  };

  return {
    ok: true,
    rObs,
    rCorrected,
    rClamped,
    exceedsUnity,
    attenuationFactor,
    tableData,
  };
}
