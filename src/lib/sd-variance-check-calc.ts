// Batch 223: Variance as the square of the standard deviation, plus standard deviation as the square root of variance.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeSdvVariance(input: { standardDeviation?: number }): Result<{ variance: number; tableData: TableData }> {
  const standardDeviation = input?.standardDeviation ?? 3;
  if (!(standardDeviation >= 0 && standardDeviation <= 1000000))
    return { ok: false, error: "Require standard deviation in [0, 1000000]." };
  const variance = standardDeviation * standardDeviation;
  return finiteOk({ ok: true, variance, tableData: { columns: ["SD / Variance", "Value"], rows: [["Variance", fmt(variance)]] } });
}
export function computeSdvSd(input: { variance?: number }): Result<{ standardDeviation: number; tableData: TableData }> {
  const variance = input?.variance ?? 9;
  if (!(variance >= 0 && variance <= 1000000000000))
    return { ok: false, error: "Require variance in [0, 1000000000000]." };
  const standardDeviation = Math.sqrt(variance);
  return finiteOk({ ok: true, standardDeviation, tableData: { columns: ["SD / Variance", "Value"], rows: [["Standard deviation", fmt(standardDeviation)]] } });
}
