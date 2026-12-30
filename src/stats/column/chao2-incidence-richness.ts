// Chao2 incidence-based species richness estimator (Roadmap S2-384).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseChao2Text(raw: string): Result<{ sObs: number; q1: number; q2: number; nSamples: number }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length !== 4) return { ok: false, error: "Enter 4 integers: S_obs Q1 Q2 T (samples)." };
  const vals = toks.map(Number);
  if (vals.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "All 4 values must be non-negative integers." };
  }
  const [sObs, q1, q2, nSamples] = vals;
  if (sObs < 1 || q1 + q2 > sObs || nSamples < 2) {
    return { ok: false, error: "Require S_obs >= 1, Q1+Q2 <= S_obs, and T >= 2 samples." };
  }
  return { ok: true, sObs, q1, q2, nSamples };
}

export function computeChao2Richness(input: { sObs: number; q1: number; q2: number; nSamples: number }): Result<{
  chao2: number; chao2Bc: number; ciLow: number; ciHigh: number; completenessPct: number; usedBcFallback: boolean; tableData: TableData;
}> {
  const sObs = input?.sObs; const q1 = input?.q1; const q2 = input?.q2; const nSamples = input?.nSamples;
  if (![sObs, q1, q2, nSamples].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "S_obs, Q1, Q2, and T must be non-negative finite integers." };
  }
  if (sObs < 1 || q1 + q2 > sObs || nSamples < 2) {
    return { ok: false, error: "Require S_obs >= 1, Q1+Q2 <= S_obs, and T >= 2 samples." };
  }
  const m = (nSamples - 1) / nSamples;
  const chao2Bc = sObs + (m * q1 * (q1 - 1)) / (2 * (q2 + 1));
  const usedBcFallback = q2 === 0;
  const chao2 = usedBcFallback ? chao2Bc : sObs + (m * q1 * q1) / (2 * q2);
  let variance = 0;
  if (q2 > 0) {
    const r = q1 / q2;
    variance = m * q2 * (0.5 * r * r + m * r * r * r + 0.25 * m * r * r * r * r);
  } else if (q1 > 1) {
    // Bias-corrected Chao2 variance at Q2 = 0 (Chao 2005 / SPADE).
    variance = (m * q1 * (q1 - 1)) / 2 + (m * m * q1 * (2 * q1 - 1) ** 2) / 4;
  }
  // CI is for the headline (classic, or BC fallback at Q2 = 0)
  // estimate, using that estimator's variance — not the BC centre
  // paired with the classic variance (degenerate when Q1 = 1).
  const tDiff = chao2 - sObs;
  let ciLow = sObs; let ciHigh = sObs;
  if (tDiff > 0 && variance > 0) {
    const k = Math.exp(1.96 * Math.sqrt(Math.log1p(variance / (tDiff * tDiff))));
    ciLow = sObs + tDiff / k;
    ciHigh = sObs + tDiff * k;
  }
  const completenessPct = (sObs / chao2Bc) * 100;
  return finiteOk({
    ok: true, chao2, chao2Bc, ciLow, ciHigh, completenessPct, usedBcFallback,
    tableData: {
      columns: ["Chao2 Incidence Metric", "Value", "Notes"],
      rows: [
        ["Chao2 (classic)", chao2.toFixed(3), usedBcFallback ? "Q2=0 bias-corrected fallback" : `m=(T-1)/T=${m.toFixed(3)}`],
        ["Chao2 (bias-corrected)", chao2Bc.toFixed(3), `S=${sObs}, Q1=${q1}, Q2=${q2}, T=${nSamples}`],
        ["95% CI (log-normal)", `[${ciLow.toFixed(2)}, ${ciHigh.toFixed(2)}]`, "Chao (1987)"],
        ["Completeness", `${completenessPct.toFixed(1)}%`, "S_obs / Chao2_BC"],
      ],
    },
  });
}
