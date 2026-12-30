// Cleanroom classification: ISO 14644-1 particle concentration
// classes at 0.5 and 5 um, and EU GMP grade viable-count bands
// (Roadmap D4-190).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const nonNeg = (v: number) => Number.isFinite(v) && v >= 0;
export interface IsoResult { isoClass: number; band: string; tableData: TableData }
function isoFromLimits(v: number, limits: [number, number][], sizeLabel: string, title: string): Result<IsoResult> {
  if (!nonNeg(v)) return { ok: false, error: "Particle concentration must be non-negative (per m3)." };
  for (let i = 0; i < limits.length; i++) {
    const [cls, limit] = limits[i];
    // Sweep192: the table starts at ISO 3 (0.5 um) / ISO 5 (5 um), so a
    // count under the first limit may be a cleaner class than tabulated.
    const label = i === 0 ? `ISO ${cls} or cleaner` : `ISO ${cls}`;
    if (v <= limit) return { ok: true, isoClass: cls, band: label, tableData: {
      columns: [title, "Value"],
      rows: [["Classification", label],
        [`Limit at ${sizeLabel}`, `${limit} particles/m3`],
        ["Assumptions", "ISO 14644-1 maximum concentrations; at-rest/in-operation state per your SOP"]] } };
  }
  const worst = limits[limits.length - 1][0];
  return { ok: true, isoClass: worst + 1, band: `worse than ISO ${worst}`, tableData: {
    columns: [title, "Value"],
    rows: [["Classification", `worse than ISO ${worst}`],
      ["Assumptions", "Exceeds the ISO 14644-1 table range used here"]] } };
}
export function computeIsoClass05(input: { particlesPerM3: number }): Result<IsoResult> {
  return isoFromLimits(input?.particlesPerM3,
    [[2, 4], [3, 35], [4, 352], [5, 3520], [6, 35200], [7, 352000], [8, 3520000], [9, 35200000]],
    ">=0.5 um", "Cleanroom ISO class (0.5 um)");
}
export function computeIsoClass5(input: { particlesPerM3: number }): Result<IsoResult> {
  // 5 um limits start at ISO 5 in the ISO 14644-1 table.
  return isoFromLimits(input?.particlesPerM3,
    [[5, 29], [6, 293], [7, 2930], [8, 29300], [9, 293000]],
    ">=5 um", "Cleanroom ISO class (5 um)");
}
export interface GradeResult { grade: string; tableData: TableData }
export function computeGmpGradeCfu(input: { cfuPerM3: number }): Result<GradeResult> {
  const v = input?.cfuPerM3;
  if (!nonNeg(v)) return { ok: false, error: "Viable count must be non-negative (CFU/m3)." };
  const grade = v < 1 ? "Grade A" : v <= 10 ? "Grade B" : v <= 100 ? "Grade C"
    : v <= 200 ? "Grade D" : "exceeds Grade D";
  return { ok: true, grade, tableData: {
    columns: ["EU GMP grade (viable count)", "Value"],
    rows: [["Grade band", grade],
      ["Assumptions", "Active air sample limits: A <1, B 10, C 100, D 200 CFU/m3 (in operation)"]] } };
}
