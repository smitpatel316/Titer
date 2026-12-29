// Calcium imaging: deltaF/F0, peak SNR and photobleach correction
// (Roadmap D4-164).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const finite = (vals: number[]) => vals.every(Number.isFinite);
const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface DffResult { dff: number; tableData: TableData }
export function computeDeltaFF0(input: { fluorescence: number; baselineF0?: number }): Result<DffResult> {
  const fluorescence = input?.fluorescence;
  const baselineF0 = input?.baselineF0 ?? 100;
  if (!Number.isFinite(fluorescence) || fluorescence < 0) return { ok: false, error: "Fluorescence must be finite and non-negative." };
  if (!Number.isFinite(baselineF0) || baselineF0 <= 0) return { ok: false, error: "Baseline F0 must be positive." };
  const dff = (fluorescence - baselineF0) / baselineF0;
  if (!finite([dff])) return { ok: false, error: NOT_FINITE };
  return { ok: true, dff, tableData: {
    columns: ["Calcium imaging deltaF/F0", "Value"],
    rows: [["deltaF/F0", dff.toPrecision(4)],
           ["Assumptions", `Baseline F0=${baselineF0} (same units)`]],
  } };
}

export interface SnrResult { snr: number; tableData: TableData }
export function computeCalciumSnr(input: { peakDff: number; baselineSd?: number }): Result<SnrResult> {
  const peakDff = input?.peakDff;
  const baselineSd = input?.baselineSd ?? 0.05;
  if (!Number.isFinite(peakDff)) return { ok: false, error: "Peak deltaF/F0 must be finite." };
  if (peakDff < -1) return { ok: false, error: "Peak deltaF/F0 cannot be below -1 (fluorescence cannot be negative)." };
  if (!Number.isFinite(baselineSd) || baselineSd <= 0) return { ok: false, error: "Baseline SD must be positive." };
  const snr = peakDff / baselineSd;
  if (!finite([snr])) return { ok: false, error: NOT_FINITE };
  return { ok: true, snr, tableData: {
    columns: ["Calcium imaging SNR", "Value"],
    rows: [["Peak SNR", snr.toPrecision(4)],
           ["Assumptions", `Baseline deltaF/F0 SD=${baselineSd}`]],
  } };
}

export interface BleachResult { corrected: number; tableData: TableData }
export function computeBleachCorrection(input: { tauS: number; observed?: number; timeS?: number }): Result<BleachResult> {
  const tauS = input?.tauS;
  const observed = input?.observed ?? 120;
  const timeS = input?.timeS ?? 60;
  if ([tauS].some((v) => !Number.isFinite(v) || v <= 0)) return { ok: false, error: "Bleach tau must be positive." };
  if (!Number.isFinite(observed) || observed < 0 || !Number.isFinite(timeS) || timeS < 0) {
    return { ok: false, error: "Observed fluorescence and time must be finite and non-negative." };
  }
  if (timeS / tauS > 50) return { ok: false, error: "Correction factor is astronomically large (t/tau > 50); signal is fully bleached." };
  const corrected = observed * Math.exp(timeS / tauS);
  if (!finite([corrected])) return { ok: false, error: NOT_FINITE };
  return { ok: true, corrected, tableData: {
    columns: ["Calcium imaging bleach correction", "Value"],
    rows: [["Corrected fluorescence", corrected.toPrecision(4)],
           ["Assumptions", `Observed ${observed} at t=${timeS} s, single-exponential bleach tau=${tauS} s`]],
  } };
}
