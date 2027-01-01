// Batch 225: Variance of the mean from variance and sample size, plus variance from variance of the mean and sample size.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeVomVarianceMean(input: { variance?: number, sampleSize?: number }): Result<{ varianceOfMean: number; tableData: TableData }> {
  const variance = input?.variance ?? 36, sampleSize = input?.sampleSize ?? 9;
  if (!(variance >= 0 && variance <= 1000000000000 && Number.isInteger(sampleSize) && sampleSize >= 1 && sampleSize <= 1000000000))
    return { ok: false, error: "Require variance in [0, 1000000000000] and a whole sample size in [1, 1000000000]." };
  const varianceOfMean = variance / sampleSize;
  return finiteOk({ ok: true, varianceOfMean, tableData: { columns: ["Variance of the Mean", "Value"], rows: [["Variance of the mean", fmt(varianceOfMean)]] } });
}
export function computeVomVariance(input: { varianceOfMean?: number, sampleSize?: number }): Result<{ variance: number; tableData: TableData }> {
  const varianceOfMean = input?.varianceOfMean ?? 4, sampleSize = input?.sampleSize ?? 9;
  if (!(varianceOfMean >= 0 && varianceOfMean <= 1000000000000 && Number.isInteger(sampleSize) && sampleSize >= 1 && sampleSize <= 1000000000 && varianceOfMean * sampleSize <= 1000000000000))
    return { ok: false, error: "Require variance of the mean in [0, 1000000000000], a whole sample size in [1, 1000000000], and an implied variance <= 1000000000000." };
  const variance = varianceOfMean * sampleSize;
  return finiteOk({ ok: true, variance, tableData: { columns: ["Variance of the Mean", "Value"], rows: [["Variance", fmt(variance)]] } });
}
