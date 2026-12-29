// Autoclave F0 lethality, log reduction and required cycle time
// (Roadmap D4-159). Reference 121.1 C, z = 10 C.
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
export const F0_REFERENCE_C = 121.1;
export const F0_Z_C = 10;

export interface F0Result { f0Min: number; lethalityRate: number; tableData: TableData }
export function computeAutoclaveF0(input: { tempC: number; minutes: number }): Result<F0Result> {
  const { tempC, minutes } = input ?? ({} as never);
  if (!Number.isFinite(tempC) || tempC < 80 || tempC > 140) {
    return { ok: false, error: "Temperature must be within 80-140 C for the F0 model." };
  }
  if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "Minutes must be positive." };
  const lethalityRate = Math.pow(10, (tempC - F0_REFERENCE_C) / F0_Z_C);
  const f0Min = minutes * lethalityRate;
  if (!finite([f0Min, lethalityRate])) return { ok: false, error: NOT_FINITE };
  return { ok: true, f0Min, lethalityRate, tableData: {
    columns: ["Autoclave F0 lethality", "Value"],
    rows: [["F0", `${f0Min.toFixed(2)} min`],
           ["Lethality rate vs 121.1 C", `${lethalityRate.toFixed(3)}x`],
           ["Assumptions", `Hold ${minutes} min at ${tempC} C, z=10 C; heat-up/cool-down excluded`]],
  } };
}

export interface LogReductionResult { logReduction: number; tableData: TableData }
export function computeAutoclaveLogReduction(input: { f0Min: number; dValueMin?: number }): Result<LogReductionResult> {
  const f0Min = input?.f0Min;
  const dValueMin = input?.dValueMin ?? 1.5;
  if ([f0Min, dValueMin].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "F0 and D-value must be positive." };
  }
  const logReduction = f0Min / dValueMin;
  if (!finite([logReduction])) return { ok: false, error: NOT_FINITE };
  return { ok: true, logReduction, tableData: {
    columns: ["Autoclave log reduction", "Value"],
    rows: [["Log10 reduction", logReduction.toFixed(2)],
           ["Assumptions", `D121 = ${dValueMin} min (typical Geobacillus stearothermophilus BI)`]],
  } };
}

export interface RequiredTimeResult { minutes: number; tableData: TableData }
export function computeAutoclaveRequiredTime(input: { targetLogReduction: number; tempC?: number; dValueMin?: number }): Result<RequiredTimeResult> {
  const targetLogReduction = input?.targetLogReduction;
  const tempC = input?.tempC ?? F0_REFERENCE_C;
  const dValueMin = input?.dValueMin ?? 1.5;
  if (!Number.isFinite(targetLogReduction) || targetLogReduction <= 0 || targetLogReduction > 30) {
    return { ok: false, error: "Target log reduction must be in (0, 30]." };
  }
  if (!Number.isFinite(tempC) || tempC < 80 || tempC > 140) {
    return { ok: false, error: "Temperature must be within 80-140 C for the F0 model." };
  }
  if (!Number.isFinite(dValueMin) || dValueMin <= 0) return { ok: false, error: "D-value must be positive." };
  const minutes = (targetLogReduction * dValueMin) / Math.pow(10, (tempC - F0_REFERENCE_C) / F0_Z_C);
  if (!finite([minutes])) return { ok: false, error: NOT_FINITE };
  return { ok: true, minutes, tableData: {
    columns: ["Autoclave required hold time", "Value"],
    rows: [["Required hold", `${minutes.toFixed(2)} min at ${tempC} C`],
           ["Assumptions", `D121 = ${dValueMin} min, z=10 C; overkill SAL claims need bioburden data`]],
  } };
}
