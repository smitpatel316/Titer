// QTc interpretation bands, change-from-baseline thresholds and heart
// rate from RR interval (Roadmap D4-198).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface QtcResult { band: string; value: number; tableData: TableData }
export function computeQtcBand(input: { qtcMs: number }): Result<QtcResult> {
  const v = input?.qtcMs;
  if (!Number.isFinite(v) || v < 200 || v > 1000) return { ok: false, error: "QTc must lie in [200, 1000] ms." };
  const band = v > 500 ? "markedly prolonged (>500 ms): high torsades risk"
    : v > 470 ? "prolonged (>470 ms)"
    : v > 450 ? "borderline (450-470 ms)" : "within typical limits (<=450 ms)";
  return { ok: true, band, value: v, tableData: {
    columns: ["QTc band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Common cutoffs 450/470/500 ms; sex- and formula-specific limits apply (Bazett overcorrects at high heart rates)"]] } };
}
export function computeQtcDelta(input: { deltaMs: number }): Result<QtcResult> {
  const v = input?.deltaMs;
  if (!Number.isFinite(v) || v < -500 || v > 500) return { ok: false, error: "Change in QTc must lie in [-500, 500] ms." };
  const band = v > 60 ? "increase >60 ms: regulatory concern threshold crossed"
    : v > 30 ? "increase 30-60 ms: monitor"
    : v > 10 ? "increase 10-30 ms: small"
    : v < -30 ? "decrease >30 ms" : "change within +/-30 ms";
  return { ok: true, band, value: v, tableData: {
    columns: ["QTc change from baseline", "Value"],
    rows: [["Band", band],
      ["Assumptions", "ICH E14: >60 ms individual increase and >10 ms mean effect are thresholds of concern"]] } };
}
export function computeHeartRateFromRr(input: { rrMs: number }): Result<QtcResult> {
  const v = input?.rrMs;
  if (!Number.isFinite(v) || v < 200 || v > 3000) return { ok: false, error: "RR interval must lie in [200, 3000] ms." };
  const hr = 60000 / v;
  const band = hr > 100 ? "tachycardic range" : hr < 60 ? "bradycardic range" : "typical resting range";
  return { ok: true, band, value: hr, tableData: {
    columns: ["Heart rate from RR interval", "Value"],
    rows: [["Heart rate (bpm)", hr.toPrecision(4)], ["Band", band],
      ["Assumptions", "HR = 60000 / RR(ms); QTc formulas need the same-beat RR"]] } };
}
