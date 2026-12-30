// Residual solvent limits from a permitted daily exposure (ICH Q3C
// option 1 / dose-based) and exposure vs PDE (Roadmap D4-163).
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

export interface Option1Result { limitPpm: number; tableData: TableData }
export function computeSolventOption1Limit(input: { pdeMgDay: number }): Result<Option1Result> {
  const pdeMgDay = input?.pdeMgDay;
  if (!Number.isFinite(pdeMgDay) || pdeMgDay <= 0) return { ok: false, error: "PDE must be positive." };
  // ICH Q3C option 1 assumes a 10 g/day product dose: ppm = 100 * PDE.
  const limitPpm = 100 * pdeMgDay;
  if (!finite([limitPpm])) return { ok: false, error: NOT_FINITE };
  return { ok: true, limitPpm, tableData: {
    columns: ["Residual solvent option 1 limit", "Value"],
    rows: [["Limit", `${limitPpm.toPrecision(5)} ppm`],
           ...(limitPpm > 1e6 ? [["Warning", "Limit exceeds 100% w/w (1,000,000 ppm); even pure solvent is within the PDE at this dose"]] : []),
           ["Assumptions", "ICH Q3C option 1: 10 g/day maximum product dose; PDE supplied by user"]],
  } };
}

export interface DoseLimitResult { limitPpm: number; tableData: TableData }
export function computeSolventDoseLimit(input: { dailyDoseG: number; pdeMgDay?: number }): Result<DoseLimitResult> {
  const dailyDoseG = input?.dailyDoseG;
  const pdeMgDay = input?.pdeMgDay ?? 5;
  if ([dailyDoseG, pdeMgDay].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Daily dose and PDE must be positive." };
  }
  const limitPpm = Number.isFinite(1000 * pdeMgDay)
    ? (1000 * pdeMgDay) / dailyDoseG : (pdeMgDay / dailyDoseG) * 1000;
  if (!finite([limitPpm])) return { ok: false, error: NOT_FINITE };
  return { ok: true, limitPpm, tableData: {
    columns: ["Residual solvent dose-based limit", "Value"],
    rows: [["Limit", `${limitPpm.toPrecision(5)} ppm`],
           ...(limitPpm > 1e6 ? [["Warning", "Limit exceeds 100% w/w (1,000,000 ppm); even pure solvent is within the PDE at this dose"]] : []),
           ["Assumptions", `PDE=${pdeMgDay} mg/day (example value; use the solvent's ICH Q3C PDE)`]],
  } };
}

export interface ExposureResult { exposureMgDay: number; pctPde: number; tableData: TableData }
export function computeSolventExposure(input: { measuredPpm: number; dailyDoseG?: number; pdeMgDay?: number }): Result<ExposureResult> {
  const measuredPpm = input?.measuredPpm;
  const dailyDoseG = input?.dailyDoseG ?? 1;
  const pdeMgDay = input?.pdeMgDay ?? 5;
  if (!Number.isFinite(measuredPpm) || measuredPpm < 0 || measuredPpm > 1e6) {
    return { ok: false, error: "Measured ppm must be finite and within 0-1,000,000 (100% w/w)." };
  }
  if ([dailyDoseG, pdeMgDay].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Daily dose and PDE must be positive." };
  }
  const exposureMgDay = (measuredPpm / 1000) * dailyDoseG;
  const pctPde = (exposureMgDay / pdeMgDay) * 100;
  if (!finite([exposureMgDay, pctPde])) return { ok: false, error: NOT_FINITE };
  return { ok: true, exposureMgDay, pctPde, tableData: {
    columns: ["Residual solvent exposure", "Value"],
    rows: [["Exposure", `${exposureMgDay.toPrecision(4)} mg/day (${pctPde.toPrecision(4)}% of PDE)`],
           ["Verdict", pctPde <= 100 ? "Within PDE" : "EXCEEDS PDE"],
           ["Assumptions", `Dose ${dailyDoseG} g/day, PDE=${pdeMgDay} mg/day (example value)`]],
  } };
}
