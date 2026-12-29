// ICH Q3D elemental impurities: permitted daily exposure (PDE)
// converted to a concentration limit for a given daily dose, the
// exposure implied by a measured concentration, and the maximum
// daily dose a measured concentration allows (Roadmap D4-166).
// Default PDE 5 ug/day is the Q3D oral PDE for lead; override per
// element/route from the guideline table.
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface LimitResult { limitPpm: number; tableData: TableData }
export function computeQ3dLimit(input: { dailyDoseG: number; pdeUgDay?: number }): Result<LimitResult> {
  const dose = input?.dailyDoseG;
  const pde = input?.pdeUgDay ?? 5;
  if (![dose, pde].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Daily dose and PDE must be positive." };
  }
  const limitPpm = pde / dose; // ug per g = ppm
  if (!Number.isFinite(limitPpm)) return { ok: false, error: NOT_FINITE };
  return { ok: true, limitPpm, tableData: {
    columns: ["ICH Q3D elemental impurity limit", "Value"],
    rows: [["Concentration limit", `${limitPpm.toPrecision(4)} ug/g (ppm)`],
           ["Assumptions", `PDE ${pde} ug/day (default: lead, oral); daily dose ${dose} g/day`]],
  } };
}

export interface ExposureResult { exposureUgDay: number; pctPde: number; tableData: TableData }
export function computeQ3dExposure(input: { concentrationPpm: number; dailyDoseG?: number; pdeUgDay?: number }): Result<ExposureResult> {
  const ppm = input?.concentrationPpm;
  const dose = input?.dailyDoseG ?? 1;
  const pde = input?.pdeUgDay ?? 5;
  // Zero measured concentration is a valid result (0% of PDE);
  // only dose/PDE must be positive (sweep188 lane E).
  if (!Number.isFinite(ppm) || ppm < 0 || ![dose, pde].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Concentration must be non-negative; daily dose and PDE must be positive." };
  }
  const exposureUgDay = ppm * dose;
  const pctPde = (exposureUgDay / pde) * 100;
  if (![exposureUgDay, pctPde].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, exposureUgDay, pctPde, tableData: {
    columns: ["ICH Q3D elemental impurity exposure", "Value"],
    rows: [["Daily exposure", `${exposureUgDay.toPrecision(4)} ug/day (${pctPde.toPrecision(4)}% of PDE)`],
           ...(pctPde > 100 ? [["Warning", "Exposure exceeds the PDE"]] : []),
           ["Assumptions", `Daily dose ${dose} g/day; PDE ${pde} ug/day (default: lead, oral)`]],
  } };
}

export interface MaxDoseResult { maxDoseG: number; tableData: TableData }
export function computeQ3dMaxDose(input: { concentrationPpm: number; pdeUgDay?: number }): Result<MaxDoseResult> {
  const ppm = input?.concentrationPpm;
  const pde = input?.pdeUgDay ?? 5;
  if (![ppm, pde].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Concentration and PDE must be positive." };
  }
  const maxDoseG = pde / ppm;
  if (!Number.isFinite(maxDoseG)) return { ok: false, error: NOT_FINITE };
  return { ok: true, maxDoseG, tableData: {
    columns: ["ICH Q3D maximum daily dose", "Value"],
    rows: [["Maximum daily dose at PDE", `${maxDoseG.toPrecision(4)} g/day`],
           ["Assumptions", `Measured ${ppm} ug/g; PDE ${pde} ug/day (default: lead, oral)`]],
  } };
}
