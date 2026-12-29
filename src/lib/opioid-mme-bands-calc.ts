// Opioid morphine milligram equivalents (MME): daily-dose bands and
// common conversions (Roadmap D4-200).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface MmeResult { band: string; value: number; tableData: TableData }
export function computeMmeBand(input: { mmePerDay: number }): Result<MmeResult> {
  const v = input?.mmePerDay;
  if (!Number.isFinite(v) || v < 0 || v > 10000) return { ok: false, error: "MME/day must lie in [0, 10000]." };
  const band = v >= 90 ? ">=90 MME/day: high dose; careful justification and monitoring"
    : v >= 50 ? "50-89 MME/day: increased overdose risk range (CDC caution threshold)"
    : v > 0 ? "<50 MME/day" : "no opioid dose";
  return { ok: true, band, value: v, tableData: {
    columns: ["Opioid MME/day band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "CDC thresholds at 50 and 90 MME/day; conversion factors are approximations, not equianalgesic dosing guidance"]] } };
}
function convert(mg: number, factor: number, drug: string): Result<MmeResult> {
  if (!Number.isFinite(mg) || mg < 0 || mg > 10000) return { ok: false, error: `${drug} dose must lie in [0, 10000] mg/day.` };
  const value = mg * factor;
  return { ok: true, band: `${value.toPrecision(4)} MME/day`, value, tableData: {
    columns: [`${drug} to MME`, "Value"],
    rows: [["MME/day", value.toPrecision(4)],
      ["Assumptions", `CDC conversion factor ${factor}; approximations only, incomplete cross-tolerance on rotation not included`]] } };
}
export function computeOxycodoneMme(input: { mgPerDay: number }): Result<MmeResult> {
  return convert(input?.mgPerDay, 1.5, "Oxycodone");
}
export function computeHydrocodoneMme(input: { mgPerDay: number }): Result<MmeResult> {
  return convert(input?.mgPerDay, 1, "Hydrocodone");
}
