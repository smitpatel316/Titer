// Batch 218: coefficient of variation, SEM and approx 95% CI half-width.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCvvCv(input: { mean?: number; sd?: number }): Result<{ cvPct: number; status: string; tableData: TableData }> {
  const mean = input?.mean ?? 100, sd = input?.sd ?? 5;
  if (!Number.isFinite(mean) || mean === 0 || Math.abs(mean) > 1e12 || !Number.isFinite(sd) || sd < 0 || sd > 1e12)
    return { ok: false, error: "Require mean != 0 and sd >= 0 (both finite, |.| <= 1e12)." };
  const cvPct = (sd / Math.abs(mean)) * 100;
  const status = cvPct <= 5 ? "TIGHT (CV <= 5%)" : cvPct <= 15 ? "MODERATE (CV 5-15%)" : "WIDE (CV > 15%)";
  return finiteOk({ ok: true, cvPct, status, tableData: { columns: ["Coefficient of Variation", "Value"], rows: [["CV %", `${cvPct.toFixed(2)}%`], ["Band", status]] } });
}

export function computeCvvSem(input: { sd?: number; n?: number }): Result<{ sem: number; ci95HalfWidth: number; warning: string | null; tableData: TableData }> {
  const sd = input?.sd ?? 5, n = input?.n ?? 25;
  if (!Number.isFinite(sd) || sd < 0 || sd > 1e12 || !Number.isFinite(n) || !Number.isInteger(n) || n < 2 || n > 1e12)
    return { ok: false, error: "Require sd >= 0 and integer n >= 2." };
  const sem = sd / Math.sqrt(n);
  const ci95HalfWidth = 1.96 * sem;
  // 1.96 is the normal critical value; at n=2 the t critical value
  // is 12.71, so the half-width understates a true 95% CI ~6.5x.
  const warning = n < 30 ? `Normal approximation: at n=${n} a t-based 95% CI is wider (t critical > 1.96); treat this half-width as a lower bound.` : null;
  const rows: string[][] = [["SEM", sem.toFixed(3)], ["Approx 95% CI half-width (1.96*SEM)", ci95HalfWidth.toFixed(3)]];
  if (warning) rows.push(["Warning", warning]);
  return finiteOk({ ok: true, sem, ci95HalfWidth, warning, tableData: { columns: ["SEM", "Value"], rows } });
}
