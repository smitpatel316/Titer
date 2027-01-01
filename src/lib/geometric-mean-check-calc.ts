// Batch 221: Geometric mean of two positive values, plus the second value needed for a target geometric mean.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGmeMean(input: { value1?: number, value2?: number }): Result<{ geometricMean: number; tableData: TableData }> {
  const value1 = input?.value1 ?? 4, value2 = input?.value2 ?? 9;
  if (!Number.isFinite(value1) || value1 <= 0 || value1 > 1000000000000 || !Number.isFinite(value2) || value2 <= 0 || value2 > 1000000000000)
    return { ok: false, error: "Require value1 in (0, 1000000000000], value2 in (0, 1000000000000]." };
  // sqrt each first: value1*value2 underflows to 0 for tiny pairs
  // (1e-200 x 1e-200) although the mean 1e-200 is representable.
  const geometricMean = Math.sqrt(value1) * Math.sqrt(value2);
  return finiteOk({ ok: true, geometricMean, tableData: { columns: ["Geometric mean", "Value"], rows: [["Geometric mean", String(Number(geometricMean.toPrecision(6)))]] } });
}
export function computeGmeValue2(input: { geometricMean?: number, value1?: number }): Result<{ value2: number; tableData: TableData }> {
  const geometricMean = input?.geometricMean ?? 6, value1 = input?.value1 ?? 4;
  if (!Number.isFinite(geometricMean) || geometricMean <= 0 || geometricMean > 1000000000000 || !Number.isFinite(value1) || value1 <= 0 || value1 > 1000000000000)
    return { ok: false, error: "Require geometricMean in (0, 1000000000000], value1 in (0, 1000000000000]." };
  const candidates = [(geometricMean / value1) * geometricMean, geometricMean * (geometricMean / value1), geometricMean * geometricMean / value1];
  const value2 = candidates.find((v) => Number.isFinite(v) && v !== 0) ?? candidates[0];
  if (value2 > 1000000000000) return { ok: false, error: "Implied value2 exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, value2, tableData: { columns: ["Value 2", "Value"], rows: [["Value 2", String(Number(value2.toPrecision(6)))]] } });
}
