// Charlson comorbidity index bands, age points and estimated 10-year
// survival (Roadmap D4-201).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface CharlsonResult { band: string; value: number; tableData: TableData }
export function computeCharlsonBand(input: { score: number }): Result<CharlsonResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 40) return { ok: false, error: "Charlson score must be an integer 0-40." };
  const band = s === 0 ? "no comorbidity burden" : s <= 2 ? "mild comorbidity burden"
    : s <= 4 ? "moderate comorbidity burden" : "severe comorbidity burden";
  return { ok: true, band, value: s, tableData: {
    columns: ["Charlson comorbidity index", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Weighted sum of 19 conditions (original Charlson weights); age points added separately in the age-adjusted version"]] } };
}
export function computeCharlsonAgePoints(input: { ageYears: number }): Result<CharlsonResult> {
  const a = input?.ageYears;
  if (!Number.isInteger(a) || a < 0 || a > 120) return { ok: false, error: "Age must be an integer 0-120 years." };
  const points = a < 50 ? 0 : a < 60 ? 1 : a < 70 ? 2 : a < 80 ? 3 : 4;
  return { ok: true, band: `${points} age point${points === 1 ? "" : "s"}`, value: points, tableData: {
    columns: ["Charlson age points", "Value"],
    rows: [["Age points", String(points)],
      ["Assumptions", "1 point per decade from age 50 (50s=1, 60s=2, 70s=3, 80+=4)"]] } };
}
export function computeCharlsonSurvival(input: { score: number }): Result<CharlsonResult> {
  const s = input?.score;
  if (!Number.isInteger(s) || s < 0 || s > 40) return { ok: false, error: "Charlson score must be an integer 0-40." };
  const survivalPct = 100 * 0.983 ** Math.exp(0.9 * s);
  const value = Number.isFinite(survivalPct) ? survivalPct : 0;
  return { ok: true, band: `${value.toPrecision(3)}% estimated 10-year survival`, value, tableData: {
    columns: ["Charlson 10-year survival estimate", "Value"],
    rows: [["Estimated 10-year survival %", value.toPrecision(3)],
      ["Assumptions", "Original formula 0.983^exp(0.9 x score); population estimate, not an individual prognosis"]] } };
}
