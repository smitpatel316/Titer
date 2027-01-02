// Batch 226: Clearance per kilogram from total clearance and body weight, plus total clearance from clearance per kilogram and body weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeCpkPerKg(input: { totalClearanceMlPerMin?: number, bodyWeightKg?: number }): Result<{ clearanceMlPerMinPerKg: number; tableData: TableData }> {
  const totalClearanceMlPerMin = input?.totalClearanceMlPerMin ?? 420, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(totalClearanceMlPerMin >= 0 && totalClearanceMlPerMin <= 1000000000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && totalClearanceMlPerMin / bodyWeightKg <= 1000000))
    return { ok: false, error: "Require total clearance in [0, 1000000000] mL/min, body weight in (0, 10000] kg, and an implied clearance per kg <= 1000000 mL/min/kg." };
  const clearanceMlPerMinPerKg = totalClearanceMlPerMin / bodyWeightKg;
  return finiteOk({ ok: true, clearanceMlPerMinPerKg, tableData: { columns: ["Clearance per kg", "Value"], rows: [["Clearance (mL/min/kg)", fmt(clearanceMlPerMinPerKg)]] } });
}
export function computeCpkTotal(input: { clearanceMlPerMinPerKg?: number, bodyWeightKg?: number }): Result<{ totalClearanceMlPerMin: number; tableData: TableData }> {
  const clearanceMlPerMinPerKg = input?.clearanceMlPerMinPerKg ?? 6, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(clearanceMlPerMinPerKg >= 0 && clearanceMlPerMinPerKg <= 1000000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && clearanceMlPerMinPerKg * bodyWeightKg <= 1000000000))
    return { ok: false, error: "Require clearance per kg in [0, 1000000] mL/min/kg, body weight in (0, 10000] kg, and an implied total clearance <= 1000000000 mL/min." };
  const totalClearanceMlPerMin = clearanceMlPerMinPerKg * bodyWeightKg;
  return finiteOk({ ok: true, totalClearanceMlPerMin, tableData: { columns: ["Clearance per kg", "Value"], rows: [["Total clearance (mL/min)", fmt(totalClearanceMlPerMin)]] } });
}
