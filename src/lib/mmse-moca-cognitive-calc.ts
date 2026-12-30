// Cognitive screening score bands: MMSE, MoCA and Mini-Cog
// (Roadmap D4-203).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface CogResult { band: string; tableData: TableData }
function cog(v: number, max: number, label: string, bands: (s: number) => string,
    assumptions: string): Result<CogResult> {
  if (!Number.isInteger(v) || v < 0 || v > max)
    return { ok: false, error: `${label} score must be an integer 0-${max}.` };
  const band = bands(v);
  return { ok: true, band, tableData: {
    columns: [`${label} band`, "Value"],
    rows: [["Band", band], ["Assumptions", assumptions]] } };
}
export function computeMmse(input: { score: number }): Result<CogResult> {
  return cog(input?.score, 30, "MMSE",
    (s) => s >= 24 ? "no impairment by common cutoff (>=24)"
      : s >= 18 ? "mild impairment range (18-23)"
      : s >= 10 ? "moderate impairment range (10-17)" : "severe impairment range (<10)",
    "Screening bands only; education, language and sensory limits affect scores");
}
export function computeMoca(input: { score: number }): Result<CogResult> {
  return cog(input?.score, 30, "MoCA",
    (s) => s >= 26 ? "within normal range by common cutoff (>=26)"
      : s >= 18 ? "mild impairment range (18-25)"
      : s >= 10 ? "moderate impairment range (10-17)" : "severe impairment range (<10)",
    "Add 1 point for <=12 years education in the standard correction; screening, not diagnosis");
}
export function computeMiniCog(input: { score: number }): Result<CogResult> {
  return cog(input?.score, 5, "Mini-Cog",
    (s) => s >= 3 ? "negative screen (3-5)" : "positive screen (0-2): further assessment indicated",
    "3-word recall (0-3) plus clock draw (0 or 2); cutoff <3 is a positive screen");
}
