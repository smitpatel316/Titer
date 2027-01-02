// Batch 227: Z score from observed value, mean, and standard deviation, plus observed value from mean, z score, and standard deviation.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeZsvZ(input: { observedValue?: number, meanValue?: number, standardDeviation?: number }): Result<{ zScore: number; tableData: TableData }> {
  const observedValue = input?.observedValue ?? 85, meanValue = input?.meanValue ?? 70, standardDeviation = input?.standardDeviation ?? 10;
  if (!(observedValue >= -1000000000000 && observedValue <= 1000000000000 && meanValue >= -1000000000000 && meanValue <= 1000000000000 && standardDeviation > 0 && standardDeviation <= 1000000000000 && Math.abs((observedValue - meanValue) / standardDeviation) <= 1000000))
    return { ok: false, error: "Require observed and mean values in [-1000000000000, 1000000000000], standard deviation in (0, 1000000000000], and an implied z score within [-1000000, 1000000]." };
  const zScore = (observedValue - meanValue) / standardDeviation;
  return finiteOk({ ok: true, zScore, tableData: { columns: ["Z Score Value", "Value"], rows: [["Z score", fmt(zScore)]] } });
}
export function computeZsvValue(input: { meanValue?: number, zScore?: number, standardDeviation?: number }): Result<{ observedValue: number; tableData: TableData }> {
  const meanValue = input?.meanValue ?? 70, zScore = input?.zScore ?? 1.5, standardDeviation = input?.standardDeviation ?? 10;
  if (!(meanValue >= -1000000000000 && meanValue <= 1000000000000 && zScore >= -1000000 && zScore <= 1000000 && standardDeviation > 0 && standardDeviation <= 1000000000000 && Math.abs(meanValue + zScore * standardDeviation) <= 1000000000000))
    return { ok: false, error: "Require mean in [-1000000000000, 1000000000000], z score in [-1000000, 1000000], standard deviation in (0, 1000000000000], and an implied observed value within [-1000000000000, 1000000000000]." };
  const observedValue = meanValue + zScore * standardDeviation;
  return finiteOk({ ok: true, observedValue, tableData: { columns: ["Z Score Value", "Value"], rows: [["Observed value", fmt(observedValue)]] } });
}
