// Batch 218: urine output rate band and target volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number, cap = 1e12) => Number.isFinite(x) && x > 0 && x <= cap;

export function computeUriRate(input: { volumeMl?: number; hours?: number; weightKg?: number }): Result<{ rateMlKgH: number; status: string; tableData: TableData }> {
  const vol = input?.volumeMl ?? 240, hours = input?.hours ?? 6, kg = input?.weightKg ?? 70;
  if (!Number.isFinite(vol) || vol < 0 || vol > 1e9 || !pos(hours, 1e6) || !pos(kg, 1000))
    return { ok: false, error: "Require volumeMl >= 0, hours > 0, weightKg in (0, 1000]." };
  const rateMlKgH = vol / hours / kg;
  const status = rateMlKgH >= 0.5 ? "ADEQUATE (>= 0.5 mL/kg/h)" : rateMlKgH >= 0.3 ? "OLIGURIA BAND (0.3-0.5 mL/kg/h)" : "SEVERE OLIGURIA BAND (< 0.3 mL/kg/h)";
  return finiteOk({ ok: true, rateMlKgH, status, tableData: { columns: ["Urine Output Rate", "Value"], rows: [["Rate (mL/kg/h)", rateMlKgH.toFixed(2)], ["Band", status]] } });
}

export function computeUriTarget(input: { weightKg?: number; targetMlKgH?: number; hours?: number }): Result<{ requiredMl: number; requiredMlPerH: number; tableData: TableData }> {
  const kg = input?.weightKg ?? 70, target = input?.targetMlKgH ?? 0.5, hours = input?.hours ?? 6;
  if (!pos(kg, 1000) || !pos(target, 100) || !pos(hours, 1e6))
    return { ok: false, error: "Require weightKg in (0, 1000], targetMlKgH in (0, 100], hours > 0." };
  const requiredMlPerH = target * kg;
  const requiredMl = requiredMlPerH * hours;
  return finiteOk({ ok: true, requiredMl, requiredMlPerH, tableData: { columns: ["Urine Output Target", "Value"], rows: [["Required (mL/h)", requiredMlPerH.toFixed(1)], ["Required total (mL)", requiredMl.toFixed(0)]] } });
}
