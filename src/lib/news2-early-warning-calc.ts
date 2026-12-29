// NEWS2 (National Early Warning Score 2): aggregate score bands,
// single-parameter red flag, and monitoring frequency
// (Roadmap D4-191).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface News2Result { band: string; tableData: TableData }
export function computeNews2Total(input: { score: number }): Result<News2Result> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 20) return { ok: false, error: "NEWS2 total must be an integer 0-20." };
  const band = s <= 4 ? "low clinical risk" : s <= 6 ? "medium clinical risk" : "high clinical risk";
  return { ok: true, band, tableData: {
    columns: ["NEWS2 aggregate score", "Value"],
    rows: [["Band", band],
      ["Assumptions", "0-4 low, 5-6 medium (key threshold), 7+ high; a single-parameter 3 also escalates"]] } };
}
export function computeNews2RedFlag(input: { parameterScore: number }): Result<News2Result> {
  const s = input?.parameterScore;
  if (!Number.isInteger(s) || s < 0 || s > 3) return { ok: false, error: "Single-parameter score must be an integer 0-3." };
  const band = s === 3 ? "red flag: urgent review by a clinician competent in acute illness"
    : "no single-parameter red flag";
  return { ok: true, band, tableData: {
    columns: ["NEWS2 single-parameter score", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Any single parameter scoring 3 is a red flag regardless of aggregate"]] } };
}
export function computeNews2Monitoring(input: { score: number }): Result<News2Result> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 20) return { ok: false, error: "NEWS2 total must be an integer 0-20." };
  const band = s === 0 ? "minimum 12-hourly observations"
    : s <= 4 ? "4-6-hourly observations"
    : s <= 6 ? "hourly observations; urgent review"
    : "continuous monitoring; emergency review";
  return { ok: true, band, tableData: {
    columns: ["NEWS2 monitoring frequency", "Value"],
    rows: [["Band", band],
      ["Assumptions", "RCP NEWS2 recommended observation frequency by aggregate score"]] } };
}
