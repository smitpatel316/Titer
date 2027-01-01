// Batch 222: Interquartile range Q3 minus Q1, plus Q3 implied by Q1 and an IQR.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeIqrValue(input: { firstQuartile?: number, thirdQuartile?: number }): Result<{ interquartileRange: number; tableData: TableData }> {
  const firstQuartile = input?.firstQuartile ?? 5, thirdQuartile = input?.thirdQuartile ?? 9;
  if (!(firstQuartile >= -1000000000000 && firstQuartile <= 1000000000000 && thirdQuartile >= -1000000000000 && thirdQuartile <= 1000000000000 && thirdQuartile >= firstQuartile))
    return { ok: false, error: "Require Q1 and Q3 in [-1000000000000, 1000000000000] with Q3 >= Q1." };
  const interquartileRange = thirdQuartile - firstQuartile;
  return finiteOk({ ok: true, interquartileRange, tableData: { columns: ["Interquartile Range (IQR)", "Value"], rows: [["Interquartile range (Q3 - Q1)", fmt(interquartileRange)]] } });
}
export function computeIqrQ3(input: { firstQuartile?: number, interquartileRange?: number }): Result<{ thirdQuartile: number; tableData: TableData }> {
  const firstQuartile = input?.firstQuartile ?? 5, interquartileRange = input?.interquartileRange ?? 4;
  if (!(firstQuartile >= -1000000000000 && firstQuartile <= 1000000000000 && interquartileRange >= 0 && interquartileRange <= 2000000000000))
    return { ok: false, error: "Require Q1 in [-1000000000000, 1000000000000] and interquartileRange in [0, 2000000000000]." };
  const thirdQuartile = firstQuartile + interquartileRange;
  if (thirdQuartile > 1000000000000) return { ok: false, error: "Implied Q3 exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, thirdQuartile, tableData: { columns: ["Interquartile Range (IQR)", "Value"], rows: [["Third quartile Q3", fmt(thirdQuartile)]] } });
}
