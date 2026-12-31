// Batch 218: z-score, normal percentile and inverse value.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

// Abramowitz-Stegun 7.1.26 erf approximation (|eps| <= 1.5e-7).
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}
const normalCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
const refOk = (mean: number, sd: number) =>
  Number.isFinite(mean) && Math.abs(mean) <= 1e12 && Number.isFinite(sd) && sd > 0 && sd <= 1e12;

export function computeZscZ(input: { value?: number; referenceMean?: number; referenceSd?: number }): Result<{ zScore: number; percentile: number; tableData: TableData }> {
  const value = input?.value ?? 115, mean = input?.referenceMean ?? 100, sd = input?.referenceSd ?? 15;
  if (!Number.isFinite(value) || Math.abs(value) > 1e12 || !refOk(mean, sd))
    return { ok: false, error: "Require finite value/referenceMean and referenceSd > 0." };
  const zScore = (value - mean) / sd;
  if (Math.abs(zScore) > 12) return { ok: false, error: "Z-score magnitude above 12; percentile is not meaningfully distinguishable from 0/100." };
  const percentile = normalCdf(zScore) * 100;
  return finiteOk({ ok: true, zScore, percentile, tableData: { columns: ["Z-Score", "Value"], rows: [["Z-score", zScore.toFixed(2)], ["Normal percentile", percentile < 0.1 || percentile > 99.9 ? percentile.toFixed(3) : percentile.toFixed(1)]] } });
}

export function computeZscValue(input: { zScore?: number; referenceMean?: number; referenceSd?: number }): Result<{ value: number; tableData: TableData }> {
  const z = input?.zScore ?? 1, mean = input?.referenceMean ?? 100, sd = input?.referenceSd ?? 15;
  if (!Number.isFinite(z) || Math.abs(z) > 12 || !refOk(mean, sd))
    return { ok: false, error: "Require zScore in [-12, 12], finite referenceMean, referenceSd > 0." };
  const value = mean + z * sd;
  return finiteOk({ ok: true, value, tableData: { columns: ["Value from Z-Score", "Value"], rows: [["Value", value.toFixed(2)]] } });
}
