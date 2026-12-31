// Batch 219: Normal-approximation confidence interval for a mean, plus margin of error from SD, n and z.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const sdOk = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1e12;
const nOk = (x: number) => Number.isFinite(x) && Number.isInteger(x) && x >= 2 && x <= 1e12;
const zOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 10;
export function computeCimCi(input: { mean?: number; sd?: number; n?: number; zValue?: number }): Result<{ lower: number; upper: number; margin: number; warning: string | null; tableData: TableData }> {
  const mean = input?.mean ?? 100, sd = input?.sd ?? 15, n = input?.n ?? 36, zValue = input?.zValue ?? 1.96;
  if (!Number.isFinite(mean) || Math.abs(mean) > 1e15 || !sdOk(sd) || !nOk(n) || !zOk(zValue))
    return { ok: false, error: "Require mean within 1e15, sd in [0, 1e12], integer n in [2, 1e12], zValue in (0, 10]." };
  const margin = zValue * (sd / Math.sqrt(n));
  const lower = mean - margin, upper = mean + margin;
  // z is the normal critical value; at small n a t-based CI is
  // wider (same caveat as the SEM tool, sweep 200).
  const warning = n < 30 ? `Normal approximation: at n=${n} a t-based CI is wider (t critical > z); treat this interval as a lower bound on width.` : null;
  // Endpoint precision must resolve the margin: 6 sig figs
  // collapses a narrow interval around a large mean to zero width
  // in the exported table (CR #1031). Use enough digits that the
  // last place is well below the margin.
  const fmtEndpoint = (x: number) => {
    if (margin === 0 || x === 0) return String(Number(x.toPrecision(6)));
    const digits = Math.min(17, Math.max(6, Math.ceil(Math.log10(Math.abs(x) / margin)) + 3));
    return String(Number(x.toPrecision(digits)));
  };
  const rows: string[][] = [["Lower", fmtEndpoint(lower)], ["Upper", fmtEndpoint(upper)], ["Margin of error", String(Number(margin.toPrecision(6)))]];
  if (warning) rows.push(["Warning", warning]);
  return finiteOk({ ok: true, lower, upper, margin, warning, tableData: { columns: ["Confidence Interval (Mean)", "Value"], rows } });
}
export function computeCimMargin(input: { sd?: number; n?: number; zValue?: number }): Result<{ margin: number; sem: number; tableData: TableData }> {
  const sd = input?.sd ?? 15, n = input?.n ?? 36, zValue = input?.zValue ?? 1.96;
  if (!sdOk(sd) || !nOk(n) || !zOk(zValue))
    return { ok: false, error: "Require sd in [0, 1e12], integer n in [2, 1e12], zValue in (0, 10]." };
  const sem = sd / Math.sqrt(n);
  const margin = zValue * sem;
  return finiteOk({ ok: true, margin, sem, tableData: { columns: ["Margin of Error", "Value"], rows: [["Margin of error", String(Number(margin.toPrecision(6)))], ["SEM", String(Number(sem.toPrecision(6)))]] } });
}
