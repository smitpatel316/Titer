// Batch 220: SEM from standard deviation and n, plus SD back-calculated from SEM and n.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSemSem(input: { standardDeviation?: number, sampleSize?: number }): Result<{ standardError: number; tableData: TableData }> {
  const standardDeviation = input?.standardDeviation ?? 15, sampleSize = input?.sampleSize ?? 25;
  if (!Number.isFinite(standardDeviation) || standardDeviation < 0 || standardDeviation > 1000000000000 || !Number.isFinite(sampleSize) || !Number.isInteger(sampleSize) || sampleSize < 2 || sampleSize > 1000000000000)
    return { ok: false, error: "Require standardDeviation in [0, 1000000000000], integer sampleSize in [2, 1000000000000]." };
  const standardError = standardDeviation / Math.sqrt(sampleSize);
  return finiteOk({ ok: true, standardError, tableData: { columns: ["SEM", "Value"], rows: [["Standard error", String(Number(standardError.toPrecision(6)))]] } });
}
export function computeSemSd(input: { standardError?: number, sampleSize?: number }): Result<{ standardDeviation: number; tableData: TableData }> {
  const standardError = input?.standardError ?? 3, sampleSize = input?.sampleSize ?? 25;
  if (!Number.isFinite(standardError) || standardError < 0 || standardError > 1000000000000 || !Number.isFinite(sampleSize) || !Number.isInteger(sampleSize) || sampleSize < 2 || sampleSize > 1000000000000)
    return { ok: false, error: "Require standardError in [0, 1000000000000], integer sampleSize in [2, 1000000000000]." };
  const standardDeviation = standardError * Math.sqrt(sampleSize);
  return finiteOk({ ok: true, standardDeviation, tableData: { columns: ["SD from SEM", "Value"], rows: [["Standard deviation", String(Number(standardDeviation.toPrecision(6)))]] } });
}
