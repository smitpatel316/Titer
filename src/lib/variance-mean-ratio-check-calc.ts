// Batch 224: Variance-to-mean ratio (index of dispersion) for count data, plus variance from the ratio and mean.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeVmrRatio(input: { variance?: number, mean?: number }): Result<{ ratio: number; tableData: TableData }> {
  const variance = input?.variance ?? 30, mean = input?.mean ?? 10;
  if (!(variance >= 0 && variance <= 1000000000000 && mean > 0 && mean <= 1000000000))
    return { ok: false, error: "Require variance in [0, 1000000000000] and mean in (0, 1000000000] for count data." };
  let ratio = variance / mean;
  if (ratio > 1000000 * (1 + 1e-9)) return { ok: false, error: "Implied variance/mean ratio exceeds the supported maximum 1000000." };
  ratio = Math.min(ratio, 1000000);
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Variance / Mean Ratio", "Value"], rows: [["Variance/mean ratio", fmt(ratio)]] } });
}
export function computeVmrVariance(input: { ratio?: number, mean?: number }): Result<{ variance: number; tableData: TableData }> {
  const ratio = input?.ratio ?? 3, mean = input?.mean ?? 10;
  if (!(ratio >= 0 && ratio <= 1000000 && mean > 0 && mean <= 1000000000))
    return { ok: false, error: "Require variance/mean ratio in [0, 1000000] and mean in (0, 1000000000] for count data." };
  let variance = ratio * mean;
  if (variance > 1000000000000 * (1 + 1e-9)) return { ok: false, error: "Implied variance exceeds the supported maximum 1000000000000." };
  variance = Math.min(variance, 1000000000000);
  return finiteOk({ ok: true, variance, tableData: { columns: ["Variance / Mean Ratio", "Value"], rows: [["Variance", fmt(variance)]] } });
}
