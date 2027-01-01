// Batch 221: Harmonic mean of two positive values, plus the second value needed for a target harmonic mean.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeHmeMean(input: { value1?: number, value2?: number }): Result<{ harmonicMean: number; tableData: TableData }> {
  const value1 = input?.value1 ?? 4, value2 = input?.value2 ?? 12;
  if (!Number.isFinite(value1) || value1 <= 0 || value1 > 1000000000000 || !Number.isFinite(value2) || value2 <= 0 || value2 > 1000000000000)
    return { ok: false, error: "Require value1 in (0, 1000000000000], value2 in (0, 1000000000000]." };
  const harmonicMean = 2 / (1 / value1 + 1 / value2);
  return finiteOk({ ok: true, harmonicMean, tableData: { columns: ["Harmonic mean", "Value"], rows: [["Harmonic mean", String(Number(harmonicMean.toPrecision(6)))]] } });
}
export function computeHmeValue2(input: { harmonicMean?: number, value1?: number }): Result<{ value2: number; tableData: TableData }> {
  const harmonicMean = input?.harmonicMean ?? 6, value1 = input?.value1 ?? 4;
  if (!Number.isFinite(harmonicMean) || harmonicMean <= 0 || harmonicMean > 1000000000000 || !Number.isFinite(value1) || value1 <= 0 || value1 > 1000000000000)
    return { ok: false, error: "Require harmonicMean in (0, 1000000000000], value1 in (0, 1000000000000]." };
  if (2 / harmonicMean - 1 / value1 <= 0) return { ok: false, error: "Require harmonicMean < 2 * value1 so the second value is positive." };
  const value2 = 1 / (2 / harmonicMean - 1 / value1);
  return finiteOk({ ok: true, value2, tableData: { columns: ["Value 2", "Value"], rows: [["Value 2", String(Number(value2.toPrecision(6)))]] } });
}
