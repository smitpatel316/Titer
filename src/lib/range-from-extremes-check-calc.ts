// Batch 227: Range from maximum and minimum values, plus maximum value from minimum value and range.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeRfeRange(input: { maximumValue?: number, minimumValue?: number }): Result<{ rangeValue: number; tableData: TableData }> {
  const maximumValue = input?.maximumValue ?? 20, minimumValue = input?.minimumValue ?? 5;
  if (!(maximumValue >= -1000000000000 && maximumValue <= 1000000000000 && minimumValue >= -1000000000000 && minimumValue <= 1000000000000 && maximumValue >= minimumValue))
    return { ok: false, error: "Require maximum and minimum in [-1000000000000, 1000000000000], with maximum no less than minimum." };
  const rangeValue = maximumValue - minimumValue;
  return finiteOk({ ok: true, rangeValue, tableData: { columns: ["Range from Extremes", "Value"], rows: [["Range", fmt(rangeValue)]] } });
}
export function computeRfeMaximum(input: { minimumValue?: number, rangeValue?: number }): Result<{ maximumValue: number; tableData: TableData }> {
  const minimumValue = input?.minimumValue ?? 5, rangeValue = input?.rangeValue ?? 15;
  if (!(minimumValue >= -1000000000000 && minimumValue <= 1000000000000 && rangeValue >= 0 && rangeValue <= 2000000000000 && minimumValue + rangeValue <= 1000000000000))
    return { ok: false, error: "Require minimum in [-1000000000000, 1000000000000], range in [0, 2000000000000], and an implied maximum <= 1000000000000." };
  const maximumValue = minimumValue + rangeValue;
  return finiteOk({ ok: true, maximumValue, tableData: { columns: ["Range from Extremes", "Value"], rows: [["Maximum value", fmt(maximumValue)]] } });
}
