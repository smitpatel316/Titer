// Insulin total-daily-dose rules of thumb: 1800 rule (correction
// factor), 500 rule (carb ratio) and basal share of TDD
// (Roadmap D4-194).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
function tddOf(input: { tddUnits: number }): number | null {
  const v = input?.tddUnits;
  return Number.isFinite(v) && v > 0 && v <= 1000 ? v : null;
}
export interface InsulinResult { value: number; tableData: TableData }
export function computeInsulinCorrectionFactor(input: { tddUnits: number }): Result<InsulinResult> {
  const tdd = tddOf(input);
  if (tdd === null) return { ok: false, error: "Total daily dose must be in (0, 1000] units." };
  const value = 1800 / tdd;
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "Total daily dose is too small to produce a finite positive estimate." };
  return { ok: true, value, tableData: {
    columns: ["Insulin correction factor (1800 rule)", "Value"],
    rows: [["mg/dL drop per unit", value.toPrecision(4)],
      ["Assumptions", "1800 rule for rapid-acting insulin; starting estimate only, not dosing advice"]] } };
}
export function computeInsulinCarbRatio(input: { tddUnits: number }): Result<InsulinResult> {
  const tdd = tddOf(input);
  if (tdd === null) return { ok: false, error: "Total daily dose must be in (0, 1000] units." };
  const value = 500 / tdd;
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "Total daily dose is too small to produce a finite positive estimate." };
  return { ok: true, value, tableData: {
    columns: ["Insulin carb ratio (500 rule)", "Value"],
    rows: [["Grams carbohydrate per unit", value.toPrecision(4)],
      ["Assumptions", "500 rule; starting estimate only, not dosing advice"]] } };
}
export function computeInsulinBasalShare(input: { tddUnits: number }): Result<InsulinResult> {
  const tdd = tddOf(input);
  if (tdd === null) return { ok: false, error: "Total daily dose must be in (0, 1000] units." };
  const value = 0.5 * tdd;
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "Total daily dose is too small to produce a finite positive estimate." };
  return { ok: true, value, tableData: {
    columns: ["Insulin basal share of TDD", "Value"],
    rows: [["Basal units/day (50% of TDD)", value.toPrecision(4)],
      ["Assumptions", "Basal typically ~50% of TDD; starting estimate only, not dosing advice"]] } };
}
