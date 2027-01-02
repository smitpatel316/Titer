// Batch 226: Mean from a total value and whole sample count, plus total value from mean and whole sample count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeMftMean(input: { totalValue?: number, sampleCount?: number }): Result<{ meanValue: number; tableData: TableData }> {
  const totalValue = input?.totalValue ?? 240, sampleCount = input?.sampleCount ?? 12;
  if (!(Math.abs(totalValue) <= 1000000000000 && Number.isInteger(sampleCount) && sampleCount >= 1 && sampleCount <= 10000000 && Math.abs(totalValue / sampleCount) <= 1000000000000))
    return { ok: false, error: "Require total value in [-1000000000000, 1000000000000], a whole sample count in [1, 10000000], and an implied mean in [-1000000000000, 1000000000000]." };
  const meanValue = totalValue / sampleCount;
  return finiteOk({ ok: true, meanValue, tableData: { columns: ["Mean from Total", "Value"], rows: [["Mean value", fmt(meanValue)]] } });
}
export function computeMftTotal(input: { meanValue?: number, sampleCount?: number }): Result<{ totalValue: number; tableData: TableData }> {
  const meanValue = input?.meanValue ?? 20, sampleCount = input?.sampleCount ?? 12;
  if (!(Math.abs(meanValue) <= 1000000000000 && Number.isInteger(sampleCount) && sampleCount >= 1 && sampleCount <= 10000000 && Math.abs(meanValue * sampleCount) <= 1000000000000))
    return { ok: false, error: "Require mean value in [-1000000000000, 1000000000000], a whole sample count in [1, 10000000], and an implied total in [-1000000000000, 1000000000000]." };
  const totalValue = meanValue * sampleCount;
  return finiteOk({ ok: true, totalValue, tableData: { columns: ["Mean from Total", "Value"], rows: [["Total value", fmt(totalValue)]] } });
}
