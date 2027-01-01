// Batch 222: Midrange (minimum + maximum) / 2, plus the maximum implied by a midrange and minimum.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeMidValue(input: { minimum?: number, maximum?: number }): Result<{ midrange: number; tableData: TableData }> {
  const minimum = input?.minimum ?? 2, maximum = input?.maximum ?? 10;
  if (!(minimum >= -1000000000000 && minimum <= 1000000000000 && maximum >= -1000000000000 && maximum <= 1000000000000 && maximum >= minimum))
    return { ok: false, error: "Require minimum and maximum in [-1000000000000, 1000000000000] with maximum >= minimum." };
  const midrange = (minimum + maximum) / 2;
  return finiteOk({ ok: true, midrange, tableData: { columns: ["Midrange", "Value"], rows: [["Midrange", fmt(midrange)]] } });
}
export function computeMidMaximum(input: { midrange?: number, minimum?: number }): Result<{ maximum: number; tableData: TableData }> {
  const midrange = input?.midrange ?? 6, minimum = input?.minimum ?? 2;
  if (!(midrange >= -1000000000000 && midrange <= 1000000000000 && minimum >= -1000000000000 && minimum <= 1000000000000 && midrange >= minimum))
    return { ok: false, error: "Require midrange and minimum in [-1000000000000, 1000000000000] with midrange >= minimum." };
  const maximum = 2 * midrange - minimum;
  if (maximum > 1000000000000) return { ok: false, error: "Implied maximum exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, maximum, tableData: { columns: ["Midrange", "Value"], rows: [["Maximum", fmt(maximum)]] } });
}
