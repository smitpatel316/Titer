// Batch 220: Weighted mean of two values, plus the second value needed to reach a target weighted mean.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeWmeMean(input: { value1?: number, weight1?: number, value2?: number, weight2?: number }): Result<{ weightedMean: number; tableData: TableData }> {
  const value1 = input?.value1 ?? 80, weight1 = input?.weight1 ?? 2, value2 = input?.value2 ?? 90, weight2 = input?.weight2 ?? 3;
  if (!Number.isFinite(value1) || value1 < -1000000000000 || value1 > 1000000000000 || !Number.isFinite(weight1) || weight1 <= 0 || weight1 > 1000000000000 || !Number.isFinite(value2) || value2 < -1000000000000 || value2 > 1000000000000 || !Number.isFinite(weight2) || weight2 <= 0 || weight2 > 1000000000000)
    return { ok: false, error: "Require value1 in [-1000000000000, 1000000000000], weight1 in (0, 1000000000000], value2 in [-1000000000000, 1000000000000], weight2 in (0, 1000000000000]." };
  const weightedMean = (value1 * weight1 + value2 * weight2) / (weight1 + weight2);
  return finiteOk({ ok: true, weightedMean, tableData: { columns: ["Weighted Mean", "Value"], rows: [["Weighted mean", String(Number(weightedMean.toPrecision(6)))]] } });
}
export function computeWmeValue2(input: { targetMean?: number, value1?: number, weight1?: number, weight2?: number }): Result<{ value2: number; tableData: TableData }> {
  const targetMean = input?.targetMean ?? 86, value1 = input?.value1 ?? 80, weight1 = input?.weight1 ?? 2, weight2 = input?.weight2 ?? 3;
  if (!Number.isFinite(targetMean) || targetMean < -1000000000000 || targetMean > 1000000000000 || !Number.isFinite(value1) || value1 < -1000000000000 || value1 > 1000000000000 || !Number.isFinite(weight1) || weight1 <= 0 || weight1 > 1000000000000 || !Number.isFinite(weight2) || weight2 <= 0 || weight2 > 1000000000000)
    return { ok: false, error: "Require targetMean in [-1000000000000, 1000000000000], value1 in [-1000000000000, 1000000000000], weight1 in (0, 1000000000000], weight2 in (0, 1000000000000]." };
  const value2 = (targetMean * (weight1 + weight2) - value1 * weight1) / weight2;
  return finiteOk({ ok: true, value2, tableData: { columns: ["Value 2 Needed", "Value"], rows: [["Value 2 needed", String(Number(value2.toPrecision(6)))]] } });
}
