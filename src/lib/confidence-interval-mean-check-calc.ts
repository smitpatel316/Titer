// Batch 219: Normal-approximation confidence interval for a mean, plus margin of error from SD, n and z.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const sdOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;
const nOk = (x: number) => Number.isFinite(x) && x >= 1 && x <= 1e12;
const zOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 10;
export function computeCimCi(input: { mean?: number; sd?: number; n?: number; zValue?: number }): Result<{ lower: number; upper: number; margin: number; tableData: TableData }> {
  const mean = input?.mean ?? 100, sd = input?.sd ?? 15, n = input?.n ?? 36, zValue = input?.zValue ?? 1.96;
  if (!Number.isFinite(mean) || Math.abs(mean) > 1e15 || !sdOk(sd) || !nOk(n) || !zOk(zValue))
    return { ok: false, error: "Require mean within 1e15, sd in (0, 1e12], n in [1, 1e12], zValue in (0, 10]." };
  const margin = zValue * (sd / Math.sqrt(n));
  const lower = mean - margin, upper = mean + margin;
  return finiteOk({ ok: true, lower, upper, margin, tableData: { columns: ["Confidence Interval (Mean)", "Value"], rows: [["Lower", lower.toFixed(3)], ["Upper", upper.toFixed(3)], ["Margin of error", margin.toFixed(3)]] } });
}
export function computeCimMargin(input: { sd?: number; n?: number; zValue?: number }): Result<{ margin: number; sem: number; tableData: TableData }> {
  const sd = input?.sd ?? 15, n = input?.n ?? 36, zValue = input?.zValue ?? 1.96;
  if (!sdOk(sd) || !nOk(n) || !zOk(zValue))
    return { ok: false, error: "Require sd in (0, 1e12], n in [1, 1e12], zValue in (0, 10]." };
  const sem = sd / Math.sqrt(n);
  const margin = zValue * sem;
  return finiteOk({ ok: true, margin, sem, tableData: { columns: ["Margin of Error", "Value"], rows: [["Margin of error", margin.toFixed(3)], ["SEM", sem.toFixed(3)]] } });
}
