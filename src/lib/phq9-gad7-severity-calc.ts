// Depression/anxiety screening severity bands: PHQ-9, GAD-7 and the
// PHQ-2 ultra-brief screen (Roadmap D4-195).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface SeverityResult { band: string; tableData: TableData }
export function computePhq9(input: { score: number }): Result<SeverityResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 27) return { ok: false, error: "PHQ-9 score must be an integer 0-27." };
  const band = s <= 4 ? "minimal" : s <= 9 ? "mild" : s <= 14 ? "moderate"
    : s <= 19 ? "moderately severe" : "severe";
  return { ok: true, band, tableData: {
    columns: ["PHQ-9 severity", "Value"],
    rows: [["Band", band],
      ["Assumptions", "0-4 minimal, 5-9 mild, 10-14 moderate, 15-19 moderately severe, 20-27 severe; screening, not diagnosis"]] } };
}
export function computeGad7(input: { score: number }): Result<SeverityResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 21) return { ok: false, error: "GAD-7 score must be an integer 0-21." };
  const band = s <= 4 ? "minimal" : s <= 9 ? "mild" : s <= 14 ? "moderate" : "severe";
  return { ok: true, band, tableData: {
    columns: ["GAD-7 severity", "Value"],
    rows: [["Band", band],
      ["Assumptions", "0-4 minimal, 5-9 mild, 10-14 moderate, 15-21 severe; screening, not diagnosis"]] } };
}
export function computePhq2(input: { score: number }): Result<SeverityResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 6) return { ok: false, error: "PHQ-2 score must be an integer 0-6." };
  const band = s >= 3 ? "positive screen: follow up with PHQ-9" : "negative screen";
  return { ok: true, band, tableData: {
    columns: ["PHQ-2 screen", "Value"],
    rows: [["Band", band],
      ["Assumptions", "PHQ-2 cutoff >=3 is a positive depression screen"]] } };
}
