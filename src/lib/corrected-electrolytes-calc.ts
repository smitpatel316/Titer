// Electrolyte corrections: sodium corrected for hyperglycaemia
// (Katz 1.6, Hillier 2.4 per 100 mg/dL glucose above 100),
// calcium corrected for albumin, and free-water deficit in
// hypernatraemia (Roadmap D4-179).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface CorrectedNaResult { correctedNa: number; tableData: TableData }
export function computeCorrectedSodium(input: { sodium: number; glucoseMgDl?: number }): Result<CorrectedNaResult> {
  const na = input?.sodium;
  const glucose = input?.glucoseMgDl ?? 400;
  if (![na, glucose].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Sodium and glucose must be positive." };
  }
  const correctedNa = na + 1.6 * Math.max(0, (glucose - 100) / 100);
  if (!Number.isFinite(correctedNa)) return { ok: false, error: NOT_FINITE };
  return { ok: true, correctedNa, tableData: {
    columns: ["Corrected sodium (hyperglycaemia)", "Value"],
    rows: [["Corrected sodium", `${correctedNa.toPrecision(4)} mmol/L`],
           ["Assumptions", `Measured Na ${na} mmol/L; glucose ${glucose} mg/dL; Katz +1.6 per 100 mg/dL above 100 (Hillier uses 2.4)`]],
  } };
}

export interface CorrectedCaResult { correctedCaMgDl: number; tableData: TableData }
export function computeCorrectedCalcium(input: { calciumMgDl: number; albuminGdl?: number }): Result<CorrectedCaResult> {
  const ca = input?.calciumMgDl;
  const albumin = input?.albuminGdl ?? 2.5;
  if (![ca, albumin].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Calcium and albumin must be positive." };
  }
  const correctedCaMgDl = ca + 0.8 * (4 - albumin);
  if (!Number.isFinite(correctedCaMgDl)) return { ok: false, error: NOT_FINITE };
  return { ok: true, correctedCaMgDl, tableData: {
    columns: ["Corrected calcium (albumin)", "Value"],
    rows: [["Corrected calcium", `${correctedCaMgDl.toPrecision(4)} mg/dL`],
           ["Assumptions", `Measured Ca ${ca} mg/dL; albumin ${albumin} g/dL; +0.8 mg/dL per 1 g/dL below 4.0`]],
  } };
}

export interface WaterDeficitResult { deficitL: number; tableData: TableData }
export function computeFreeWaterDeficit(input: { sodium: number; weightKg?: number }): Result<WaterDeficitResult> {
  const na = input?.sodium;
  const weight = input?.weightKg ?? 70;
  if (![na, weight].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Sodium and weight must be positive." };
  }
  const tbw = 0.6 * weight;
  const deficitL = tbw * (na / 140 - 1);
  if (!Number.isFinite(deficitL)) return { ok: false, error: NOT_FINITE };
  return { ok: true, deficitL, tableData: {
    columns: ["Free-water deficit", "Value"],
    rows: [[deficitL < 0 ? "Free-water excess (negative deficit)" : "Free-water deficit", `${deficitL.toPrecision(4)} L`],
           ["Assumptions", `Na ${na} mmol/L; weight ${weight} kg; total body water 0.6 x weight; target Na 140${deficitL < 0 ? "; sodium below 140, so the negative deficit is a free-water excess" : ""}`]],
  } };
}
