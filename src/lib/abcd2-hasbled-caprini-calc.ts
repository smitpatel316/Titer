// Risk score bands: ABCD2 (TIA), HAS-BLED (bleeding on
// anticoagulation) and Caprini (VTE) (Roadmap D4-197).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface RiskBandResult { band: string; tableData: TableData }
export function computeAbcd2(input: { score: number }): Result<RiskBandResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 7) return { ok: false, error: "ABCD2 score must be an integer 0-7." };
  const band = s <= 3 ? "low risk (~1.0% 2-day stroke risk)"
    : s <= 5 ? "moderate risk (~4.1% 2-day stroke risk)"
    : "high risk (~8.1% 2-day stroke risk)";
  return { ok: true, band, tableData: {
    columns: ["ABCD2 TIA risk", "Value"],
    rows: [["Band", band],
      ["Assumptions", "0-3 low, 4-5 moderate, 6-7 high; 2-day stroke risks from the derivation cohorts"]] } };
}
export function computeHasBled(input: { score: number }): Result<RiskBandResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 9) return { ok: false, error: "HAS-BLED score must be an integer 0-9." };
  const band = s <= 1 ? "low bleeding risk" : s === 2 ? "moderate bleeding risk"
    : "high bleeding risk: caution and regular review";
  return { ok: true, band, tableData: {
    columns: ["HAS-BLED bleeding risk", "Value"],
    rows: [["Band", band],
      ["Assumptions", "0-1 low, 2 moderate, >=3 high; high score flags modifiable factors, not automatic withholding"]] } };
}
export function computeCaprini(input: { score: number }): Result<RiskBandResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 40) return { ok: false, error: "Caprini score must be an integer 0-40." };
  const band = s <= 1 ? "low VTE risk" : s === 2 ? "moderate VTE risk"
    : s <= 4 ? "high VTE risk" : "highest VTE risk";
  return { ok: true, band, tableData: {
    columns: ["Caprini VTE risk", "Value"],
    rows: [["Band", band],
      ["Assumptions", "0-1 low, 2 moderate, 3-4 high, >=5 highest; prophylaxis per local protocol"]] } };
}
