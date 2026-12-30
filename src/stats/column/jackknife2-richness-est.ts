// Second-order Jackknife incidence richness estimator (Roadmap S2-386).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseJackknife2Text(raw: string): Result<{ sObs: number; q1: number; q2: number; nSamples: number }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length !== 4) return { ok: false, error: "Enter 4 integers: S_obs Q1 Q2 k (samples)." };
  const vals = toks.map(Number);
  if (vals.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "All 4 values must be non-negative integers." };
  }
  const [sObs, q1, q2, nSamples] = vals;
  if (sObs < 1 || q1 + q2 > sObs || nSamples < 3) {
    return { ok: false, error: "Require S_obs >= 1, Q1+Q2 <= S_obs, and k >= 3 samples." };
  }
  return { ok: true, sObs, q1, q2, nSamples };
}

export function computeJackknife2Richness(input: { sObs: number; q1: number; q2: number; nSamples: number }): Result<{
  jack2: number; jack1: number; completenessPct: number; tableData: TableData;
}> {
  const sObs = input?.sObs; const q1 = input?.q1; const q2 = input?.q2; const k = input?.nSamples;
  if (![sObs, q1, q2, k].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "S_obs, Q1, Q2, and k must be non-negative finite integers." };
  }
  if (sObs < 1 || q1 + q2 > sObs || k < 3) {
    return { ok: false, error: "Require S_obs >= 1, Q1+Q2 <= S_obs, and k >= 3 samples." };
  }
  const jack1 = sObs + (q1 * (k - 1)) / k;
  const jack2 = sObs + (q1 * (2 * k - 3)) / k - (q2 * (k - 2) * (k - 2)) / (k * (k - 1));
  if (!Number.isFinite(jack2) || jack2 <= 0) return { ok: false, error: "Jackknife-2 estimate must be positive." };
  const completenessPct = Math.min(100, (sObs / jack2) * 100);
  return finiteOk({
    ok: true, jack2, jack1, completenessPct,
    tableData: {
      columns: ["Jackknife-2 Metric", "Value", "Notes"],
      rows: [
        ["Jackknife-2", jack2.toFixed(3), `S=${sObs}, Q1=${q1}, Q2=${q2}, k=${k}`],
        ["Jackknife-1 (ref)", jack1.toFixed(3), "S_obs + Q1*(k-1)/k"],
        ["Completeness", `${completenessPct.toFixed(1)}%`, "S_obs / Jackknife-2"],
      ],
    },
  });
}
