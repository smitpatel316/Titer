// Batch 227: Variance from standard deviation, plus standard deviation from variance.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeVsdVariance(input: { standardDeviation?: number }): Result<{ varianceValue: number; tableData: TableData }> {
  const standardDeviation = input?.standardDeviation ?? 4;
  if (!(standardDeviation >= 0 && standardDeviation <= 1000000))
    return { ok: false, error: "Require standard deviation in [0, 1000000]." };
  const varianceValue = standardDeviation * standardDeviation;
  return finiteOk({ ok: true, varianceValue, tableData: { columns: ["Variance from Standard Deviation", "Value"], rows: [["Variance", fmt(varianceValue)]] } });
}
export function computeVsdSd(input: { varianceValue?: number }): Result<{ standardDeviation: number; tableData: TableData }> {
  const varianceValue = input?.varianceValue ?? 16;
  if (!(varianceValue >= 0 && varianceValue <= 1000000000000))
    return { ok: false, error: "Require variance in [0, 1000000000000]." };
  const standardDeviation = Math.sqrt(varianceValue);
  return finiteOk({ ok: true, standardDeviation, tableData: { columns: ["Variance from Standard Deviation", "Value"], rows: [["Standard deviation", fmt(standardDeviation)]] } });
}
