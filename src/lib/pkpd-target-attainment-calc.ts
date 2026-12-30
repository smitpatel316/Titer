// PK/PD target attainment bands: %fT>MIC (beta-lactams), AUC24/MIC
// (fluoroquinolones/vancomycin) and Cmax/MIC (aminoglycosides)
// (Roadmap D4-192).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface PkpdResult { band: string; tableData: TableData }
export function computeFtMic(input: { pctFreeTimeAboveMic: number }): Result<PkpdResult> {
  const v = input?.pctFreeTimeAboveMic;
  if (!Number.isFinite(v) || v < 0 || v > 100) return { ok: false, error: "%fT>MIC must be 0-100." };
  const band = v >= 50 ? "at/above the typical 50% beta-lactam target"
    : v >= 40 ? "borderline (40-50%; carbapenem-range target)"
    : "below typical beta-lactam targets";
  return { ok: true, band, tableData: {
    columns: ["PK/PD %fT>MIC", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Typical targets: penicillins ~50%, cephalosporins 60-70%, carbapenems ~40% of interval above MIC (free drug)"]] } };
}
export function computeAucMic(input: { auc24Mic: number }): Result<PkpdResult> {
  const v = input?.auc24Mic;
  if (!Number.isFinite(v) || v < 0) return { ok: false, error: "AUC24/MIC must be non-negative." };
  const band = v > 600 ? "above 600 (above the vancomycin 400-600 target range)"
    : v >= 400 ? "within 400-600 (vancomycin target range)"
    : v >= 125 ? "at/above 125 (fluoroquinolone gram-negative target)"
    : "below 125";
  return { ok: true, band, tableData: {
    columns: ["PK/PD AUC24/MIC", "Value"],
    rows: [["Band", band],
      ["Assumptions", "AUC24/MIC >=125 fluoroquinolones (gram-negative); 400-600 vancomycin (assuming MIC 1 mg/L)"]] } };
}
export function computeCmaxMic(input: { cmaxMicRatio: number }): Result<PkpdResult> {
  const v = input?.cmaxMicRatio;
  if (!Number.isFinite(v) || v < 0) return { ok: false, error: "Cmax/MIC ratio must be non-negative." };
  const band = v >= 10 ? "at/above 10 (aminoglycoside target)"
    : v >= 8 ? "8-10 (lower aminoglycoside target range)" : "below 8";
  return { ok: true, band, tableData: {
    columns: ["PK/PD Cmax/MIC", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Aminoglycoside peak/MIC target typically 8-10"]] } };
}
