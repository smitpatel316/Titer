// Batch 226: Confidence interval width from upper and lower bounds, plus upper bound from lower bound and interval width.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeCiwWidth(input: { upperBound?: number, lowerBound?: number }): Result<{ intervalWidth: number; tableData: TableData }> {
  const upperBound = input?.upperBound ?? 12, lowerBound = input?.lowerBound ?? 7;
  if (!(Math.abs(upperBound) <= 1000000000000 && Math.abs(lowerBound) <= 1000000000000 && upperBound >= lowerBound && upperBound - lowerBound <= 1000000000000))
    return { ok: false, error: "Require upper and lower bounds in [-1000000000000, 1000000000000], upper bound at least lower bound, and an implied interval width <= 1000000000000." };
  const intervalWidth = upperBound - lowerBound;
  return finiteOk({ ok: true, intervalWidth, tableData: { columns: ["Confidence Interval Width", "Value"], rows: [["Interval width", fmt(intervalWidth)]] } });
}
export function computeCiwUpper(input: { lowerBound?: number, intervalWidth?: number }): Result<{ upperBound: number; tableData: TableData }> {
  const lowerBound = input?.lowerBound ?? 7, intervalWidth = input?.intervalWidth ?? 5;
  if (!(Math.abs(lowerBound) <= 1000000000000 && intervalWidth >= 0 && intervalWidth <= 1000000000000 && Math.abs(lowerBound + intervalWidth) <= 1000000000000))
    return { ok: false, error: "Require lower bound in [-1000000000000, 1000000000000], interval width in [0, 1000000000000], and an implied upper bound in [-1000000000000, 1000000000000]." };
  const upperBound = lowerBound + intervalWidth;
  return finiteOk({ ok: true, upperBound, tableData: { columns: ["Confidence Interval Width", "Value"], rows: [["Upper bound", fmt(upperBound)]] } });
}
