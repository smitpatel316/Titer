// Batch 221: Harmonic mean of two positive values, plus the second value needed for a target harmonic mean.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeHmeMean(input: { value1?: number, value2?: number }): Result<{ harmonicMean: number; tableData: TableData }> {
  const value1 = input?.value1 ?? 4, value2 = input?.value2 ?? 12;
  if (!Number.isFinite(value1) || value1 <= 0 || value1 > 1000000000000 || !Number.isFinite(value2) || value2 <= 0 || value2 > 1000000000000)
    return { ok: false, error: "Require value1 in (0, 1000000000000], value2 in (0, 1000000000000]." };
  // Scale by the smaller value: reciprocals overflow for tiny pairs
  // (1e-308 x 1e-308 -> 0) although the mean 1e-308 is representable.
  const m = Math.min(value1, value2), big = Math.max(value1, value2);
  const harmonicMean = big / m > 1e150 ? 2 * m : m * (2 * (value1 / m) * (value2 / m) / ((value1 / m) + (value2 / m)));
  return finiteOk({ ok: true, harmonicMean, tableData: { columns: ["Harmonic mean", "Value"], rows: [["Harmonic mean", String(Number(harmonicMean.toPrecision(6)))]] } });
}
export function computeHmeValue2(input: { harmonicMean?: number, value1?: number }): Result<{ value2: number; tableData: TableData }> {
  const harmonicMean = input?.harmonicMean ?? 6, value1 = input?.value1 ?? 4;
  if (!Number.isFinite(harmonicMean) || harmonicMean <= 0 || harmonicMean > 1000000000000 || !Number.isFinite(value1) || value1 <= 0 || value1 > 1000000000000)
    return { ok: false, error: "Require harmonicMean in (0, 1000000000000], value1 in (0, 1000000000000]." };
  if (harmonicMean >= 2 * value1) return { ok: false, error: "Require harmonicMean < 2 * value1 so the second value is positive." };
  // Ordering candidates: reciprocal form is inf-inf=NaN at tiny scales.
  const candidates = [(harmonicMean / (2 * value1 - harmonicMean)) * value1, harmonicMean * value1 / (2 * value1 - harmonicMean), value1 / (2 * value1 / harmonicMean - 1)];
  const value2 = candidates.find((v) => Number.isFinite(v) && v !== 0) ?? candidates[0];
  if (value2 > 1000000000000) return { ok: false, error: "Implied value2 exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, value2, tableData: { columns: ["Value 2", "Value"], rows: [["Value 2", String(Number(value2.toPrecision(6)))]] } });
}
