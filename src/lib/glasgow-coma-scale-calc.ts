// Glasgow Coma Scale total, severity band, airway threshold
// (Roadmap D4-183).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface GcsTotalResult { total: number; band: string; tableData: TableData }
const band = (t: number) => t <= 8 ? "severe" : t <= 12 ? "moderate" : "mild";
export function computeGcsTotal(input: { eye: number; verbal?: number; motor?: number }): Result<GcsTotalResult> {
  const eye = input?.eye, verbal = input?.verbal ?? 5, motor = input?.motor ?? 6;
  if (!Number.isInteger(eye) || eye < 1 || eye > 4) return { ok: false, error: "Eye response must be an integer in [1, 4]." };
  if (!Number.isInteger(verbal) || verbal < 1 || verbal > 5) return { ok: false, error: "Verbal response must be an integer in [1, 5]." };
  if (!Number.isInteger(motor) || motor < 1 || motor > 6) return { ok: false, error: "Motor response must be an integer in [1, 6]." };
  const total = eye + verbal + motor;
  return { ok: true, total, band: band(total), tableData: {
    columns: ["Glasgow Coma Scale total", "Value"],
    rows: [["Total", `${total} (${band(total)})`],
      ["Assumptions", `Eye ${eye}/4, verbal ${verbal}/5, motor ${motor}/6`]] } };
}
export interface GcsSeverityResult { total: number; band: string; tableData: TableData }
export function computeGcsSeverity(input: { total: number }): Result<GcsSeverityResult> {
  const total = input?.total;
  if (!Number.isInteger(total) || total < 3 || total > 15)
    return { ok: false, error: "GCS total must be an integer in [3, 15]." };
  return { ok: true, total, band: band(total), tableData: {
    columns: ["GCS severity band", "Value"],
    rows: [["Band", `${band(total)} (total ${total})`],
      ["Assumptions", "Severe 3-8, moderate 9-12, mild 13-15"] ] } };
}
export interface GcsAirwayResult { total: number; atOrBelow8: boolean; tableData: TableData }
export function computeGcsAirway(input: { total: number }): Result<GcsAirwayResult> {
  const total = input?.total;
  if (!Number.isInteger(total) || total < 3 || total > 15)
    return { ok: false, error: "GCS total must be an integer in [3, 15]." };
  return { ok: true, total, atOrBelow8: total <= 8, tableData: {
    columns: ["GCS airway threshold", "Value"],
    rows: [["Total <= 8", total <= 8 ? "yes - airway at risk, assess urgently" : "no"],
      ["Assumptions", "Conventional threshold only; clinical judgement governs airway decisions"] ] } };
}
