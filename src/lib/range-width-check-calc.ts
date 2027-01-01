// Batch 222: Range width (maximum minus minimum), plus the maximum implied by a minimum and range width.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeRgwWidth(input: { minimum?: number, maximum?: number }): Result<{ rangeWidth: number; tableData: TableData }> {
  const minimum = input?.minimum ?? 2, maximum = input?.maximum ?? 10;
  if (!(minimum >= -1000000000000 && minimum <= 1000000000000 && maximum >= -1000000000000 && maximum <= 1000000000000 && maximum >= minimum))
    return { ok: false, error: "Require minimum and maximum in [-1000000000000, 1000000000000] with maximum >= minimum." };
  const rangeWidth = maximum - minimum;
  return finiteOk({ ok: true, rangeWidth, tableData: { columns: ["Range Width", "Value"], rows: [["Range width", fmt(rangeWidth)]] } });
}
export function computeRgwMaximum(input: { minimum?: number, rangeWidth?: number }): Result<{ maximum: number; tableData: TableData }> {
  const minimum = input?.minimum ?? 2, rangeWidth = input?.rangeWidth ?? 8;
  if (!(minimum >= -1000000000000 && minimum <= 1000000000000 && rangeWidth >= 0 && rangeWidth <= 2000000000000))
    return { ok: false, error: "Require minimum in [-1000000000000, 1000000000000] and rangeWidth in [0, 2000000000000]." };
  const maximum = minimum + rangeWidth;
  if (maximum > 1000000000000) return { ok: false, error: "Implied maximum exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, maximum, tableData: { columns: ["Range Width", "Value"], rows: [["Maximum", fmt(maximum)]] } });
}
