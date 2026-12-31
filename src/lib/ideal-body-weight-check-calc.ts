// Batch 219: Devine ideal body weight from height, plus adjusted body weight from actual and ideal weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIbwDevine(input: { heightCm?: number; baseKg?: number }): Result<{ idealKg: number; tableData: TableData }> {
  const heightCm = input?.heightCm ?? 175, baseKg = input?.baseKg ?? 50;
  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250 || !Number.isFinite(baseKg) || baseKg < 40 || baseKg > 60)
    return { ok: false, error: "Require heightCm in [100, 250], baseKg in [40, 60] (50 male / 45.5 female)." };
  const idealKg = baseKg + 2.3 * (heightCm / 2.54 - 60);
  return finiteOk({ ok: true, idealKg, tableData: { columns: ["Ideal Body Weight", "Value"], rows: [["Devine IBW (kg)", idealKg.toFixed(1)]] } });
}
export function computeIbwAdjusted(input: { actualKg?: number; idealKg?: number }): Result<{ adjustedKg: number; tableData: TableData }> {
  const actualKg = input?.actualKg ?? 90, idealKg = input?.idealKg ?? 70;
  if (!Number.isFinite(actualKg) || actualKg <= 0 || actualKg > 1000 || !Number.isFinite(idealKg) || idealKg <= 0 || idealKg > 500)
    return { ok: false, error: "Require actualKg in (0, 1000], idealKg in (0, 500]." };
  const adjustedKg = idealKg + 0.4 * (actualKg - idealKg);
  return finiteOk({ ok: true, adjustedKg, tableData: { columns: ["Adjusted Body Weight", "Value"], rows: [["Adjusted BW (kg)", adjustedKg.toFixed(1)]] } });
}
