// Batch 226: Exposure per dose from AUC and dose, plus AUC from exposure per dose and dose.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeEpdExposure(input: { aucMgHourPerL?: number, doseMg?: number }): Result<{ exposurePerDoseHourPerL: number; tableData: TableData }> {
  const aucMgHourPerL = input?.aucMgHourPerL ?? 120, doseMg = input?.doseMg ?? 30;
  if (!(aucMgHourPerL >= 0 && aucMgHourPerL <= 1000000000 && doseMg > 0 && doseMg <= 1000000 && aucMgHourPerL / doseMg <= 1000000))
    return { ok: false, error: "Require AUC in [0, 1000000000] mg*h/L, dose in (0, 1000000] mg, and an implied exposure per dose <= 1000000 h/L." };
  const exposurePerDoseHourPerL = aucMgHourPerL / doseMg;
  return finiteOk({ ok: true, exposurePerDoseHourPerL, tableData: { columns: ["Exposure per Dose", "Value"], rows: [["Exposure per dose (h/L)", fmt(exposurePerDoseHourPerL)]] } });
}
export function computeEpdAuc(input: { exposurePerDoseHourPerL?: number, doseMg?: number }): Result<{ aucMgHourPerL: number; tableData: TableData }> {
  const exposurePerDoseHourPerL = input?.exposurePerDoseHourPerL ?? 4, doseMg = input?.doseMg ?? 30;
  if (!(exposurePerDoseHourPerL >= 0 && exposurePerDoseHourPerL <= 1000000 && typeof doseMg === "number" && doseMg >= 0 && doseMg <= 1000000 && exposurePerDoseHourPerL * doseMg <= 1000000000))
    return { ok: false, error: "Require exposure per dose in [0, 1000000] h/L, dose in [0, 1000000] mg, and an implied AUC <= 1000000000 mg*h/L." };
  const aucMgHourPerL = exposurePerDoseHourPerL * doseMg;
  return finiteOk({ ok: true, aucMgHourPerL, tableData: { columns: ["Exposure per Dose", "Value"], rows: [["AUC (mg*h/L)", fmt(aucMgHourPerL)]] } });
}
