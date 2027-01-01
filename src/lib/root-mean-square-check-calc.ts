// Batch 221: Root mean square of two values, plus the positive second value needed for a target RMS.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRmsValue(input: { value1?: number, value2?: number }): Result<{ rootMeanSquare: number; tableData: TableData }> {
  const value1 = input?.value1 ?? 3, value2 = input?.value2 ?? 4;
  if (!Number.isFinite(value1) || value1 < -1000000000000 || value1 > 1000000000000 || !Number.isFinite(value2) || value2 < -1000000000000 || value2 > 1000000000000)
    return { ok: false, error: "Require value1 in [-1000000000000, 1000000000000], value2 in [-1000000000000, 1000000000000]." };
  // Scale by the larger magnitude: squares underflow for tiny values
  // (1e-200, 0 -> 0) although the RMS ~7.07e-201 is representable.
  const scale = Math.max(Math.abs(value1), Math.abs(value2));
  const rootMeanSquare = scale === 0 ? 0 : scale * Math.sqrt(((value1 / scale) ** 2 + (value2 / scale) ** 2) / 2);
  return finiteOk({ ok: true, rootMeanSquare, tableData: { columns: ["Root mean square", "Value"], rows: [["Root mean square", String(Number(rootMeanSquare.toPrecision(6)))]] } });
}
export function computeRmsValue2(input: { rootMeanSquare?: number, value1?: number }): Result<{ value2: number; tableData: TableData }> {
  const rootMeanSquare = input?.rootMeanSquare ?? 5, value1 = input?.value1 ?? 3;
  if (!Number.isFinite(rootMeanSquare) || rootMeanSquare < 0 || rootMeanSquare > 1000000000000 || !Number.isFinite(value1) || value1 < -1000000000000 || value1 > 1000000000000)
    return { ok: false, error: "Require rootMeanSquare in [0, 1000000000000], value1 in [-1000000000000, 1000000000000]." };
  const a = Math.SQRT2 * rootMeanSquare, b = Math.abs(value1);
  if (a < b) return { ok: false, error: "Require 2 * rootMeanSquare^2 >= value1^2 so the second value is real." };
  // Factored roots avoid square underflow/cancellation at tiny scales.
  const value2 = Math.sqrt(a - b) * Math.sqrt(a + b);
  if (value2 > 1000000000000) return { ok: false, error: "Implied value2 exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, value2, tableData: { columns: ["Value 2 (positive root)", "Value"], rows: [["Value 2 (positive root)", String(Number(value2.toPrecision(6)))]] } });
}
