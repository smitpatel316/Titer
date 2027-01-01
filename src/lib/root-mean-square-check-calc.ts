// Batch 221: Root mean square of two values, plus the positive second value needed for a target RMS.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRmsValue(input: { value1?: number, value2?: number }): Result<{ rootMeanSquare: number; tableData: TableData }> {
  const value1 = input?.value1 ?? 3, value2 = input?.value2 ?? 4;
  if (!Number.isFinite(value1) || value1 < -1000000000000 || value1 > 1000000000000 || !Number.isFinite(value2) || value2 < -1000000000000 || value2 > 1000000000000)
    return { ok: false, error: "Require value1 in [-1000000000000, 1000000000000], value2 in [-1000000000000, 1000000000000]." };
  const rootMeanSquare = Math.sqrt((value1 * value1 + value2 * value2) / 2);
  return finiteOk({ ok: true, rootMeanSquare, tableData: { columns: ["Root mean square", "Value"], rows: [["Root mean square", String(Number(rootMeanSquare.toPrecision(6)))]] } });
}
export function computeRmsValue2(input: { rootMeanSquare?: number, value1?: number }): Result<{ value2: number; tableData: TableData }> {
  const rootMeanSquare = input?.rootMeanSquare ?? 5, value1 = input?.value1 ?? 3;
  if (!Number.isFinite(rootMeanSquare) || rootMeanSquare < 0 || rootMeanSquare > 1000000000000 || !Number.isFinite(value1) || value1 < -1000000000000 || value1 > 1000000000000)
    return { ok: false, error: "Require rootMeanSquare in [0, 1000000000000], value1 in [-1000000000000, 1000000000000]." };
  if (2 * rootMeanSquare * rootMeanSquare - value1 * value1 < 0) return { ok: false, error: "Require 2 * rootMeanSquare^2 >= value1^2 so the second value is real." };
  const value2 = Math.sqrt(2 * rootMeanSquare * rootMeanSquare - value1 * value1);
  return finiteOk({ ok: true, value2, tableData: { columns: ["Value 2 (positive root)", "Value"], rows: [["Value 2 (positive root)", String(Number(value2.toPrecision(6)))]] } });
}
