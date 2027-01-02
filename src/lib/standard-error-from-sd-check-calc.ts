// Batch 227: Standard error from standard deviation and whole sample count, plus standard deviation from standard error and sample count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeSesSe(input: { standardDeviation?: number, sampleCount?: number }): Result<{ standardError: number; tableData: TableData }> {
  const standardDeviation = input?.standardDeviation ?? 12, sampleCount = input?.sampleCount ?? 36;
  if (!(standardDeviation >= 0 && standardDeviation <= 1000000000000 && Number.isInteger(sampleCount) && sampleCount >= 1 && sampleCount <= 1000000000000))
    return { ok: false, error: "Require standard deviation in [0, 1000000000000] and a whole sample count in [1, 1000000000000]." };
  const standardError = standardDeviation / Math.sqrt(sampleCount);
  return finiteOk({ ok: true, standardError, tableData: { columns: ["Standard Error from SD", "Value"], rows: [["Standard error", fmt(standardError)]] } });
}
export function computeSesSd(input: { standardError?: number, sampleCount?: number }): Result<{ standardDeviation: number; tableData: TableData }> {
  const standardError = input?.standardError ?? 2, sampleCount = input?.sampleCount ?? 36;
  if (!(standardError >= 0 && standardError <= 1000000000000 && Number.isInteger(sampleCount) && sampleCount >= 1 && sampleCount <= 1000000000000 && standardError * Math.sqrt(sampleCount) <= 1000000000000))
    return { ok: false, error: "Require standard error in [0, 1000000000000], a whole sample count in [1, 1000000000000], and an implied standard deviation <= 1000000000000." };
  const standardDeviation = standardError * Math.sqrt(sampleCount);
  return finiteOk({ ok: true, standardDeviation, tableData: { columns: ["Standard Error from SD", "Value"], rows: [["Standard deviation", fmt(standardDeviation)]] } });
}
