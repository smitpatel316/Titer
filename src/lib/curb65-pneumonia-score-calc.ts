// CURB-65 pneumonia severity: approximate 30-day mortality,
// disposition band, urea criterion (Roadmap D4-187).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const MORTALITY = [0.7, 2.1, 9.2, 14.5, 40, 57];
const valid = (s: number) => Number.isInteger(s) && s >= 0 && s <= 5;
export interface CurbMortalityResult { score: number; mortalityPct: number; tableData: TableData }
export function computeCurb65Mortality(input: { score: number }): Result<CurbMortalityResult> {
  const score = input?.score;
  if (!valid(score)) return { ok: false, error: "CURB-65 score must be an integer in [0, 5]." };
  return { ok: true, score, mortalityPct: MORTALITY[score], tableData: {
    columns: ["CURB-65 mortality", "Value"],
    rows: [["30-day mortality (%, approx.)", String(MORTALITY[score])],
      ["Assumptions", "Original derivation-cohort rates; local calibration differs"] ] } };
}
export interface CurbBandResult { score: number; band: string; tableData: TableData }
export function computeCurb65Band(input: { score: number }): Result<CurbBandResult> {
  const score = input?.score;
  if (!valid(score)) return { ok: false, error: "CURB-65 score must be an integer in [0, 5]." };
  const band = score <= 1 ? "low - consider outpatient care"
    : score === 2 ? "moderate - consider hospital-supervised care"
    : "high - hospital care, assess for ICU";
  return { ok: true, score, band, tableData: {
    columns: ["CURB-65 disposition band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Confusion, urea, respiratory rate, blood pressure, age >= 65; judgement governs"] ] } };
}
export interface CurbUreaResult { ureaMmolL: number; points: number; tableData: TableData }
export function computeCurb65Urea(input: { ureaMmolL: number }): Result<CurbUreaResult> {
  const urea = input?.ureaMmolL;
  if (!Number.isFinite(urea) || urea < 0) return { ok: false, error: "Urea must be non-negative (mmol/L)." };
  const points = urea > 7 ? 1 : 0;
  return { ok: true, ureaMmolL: urea, points, tableData: {
    columns: ["CURB-65 urea criterion", "Value"],
    rows: [["Urea points", String(points)],
      ["Assumptions", "1 point when urea > 7 mmol/L (BUN > 19 mg/dL approx.)"] ] } };
}
