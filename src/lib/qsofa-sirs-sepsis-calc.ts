// Sepsis screening score bands: qSOFA, SIRS criteria count and SOFA
// total (Roadmap D4-199).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface SepsisResult { band: string; tableData: TableData }
function scoreBand(v: number, max: number, label: string, bands: (s: number) => string,
    assumptions: string): Result<SepsisResult> {
  if (!Number.isInteger(v) || v < 0 || v > max)
    return { ok: false, error: `${label} must be an integer 0-${max}.` };
  const band = bands(v);
  return { ok: true, band, tableData: {
    columns: [`${label} band`, "Value"],
    rows: [["Band", band], ["Assumptions", assumptions]] } };
}
export function computeQsofa(input: { score: number }): Result<SepsisResult> {
  return scoreBand(input?.score, 3, "qSOFA",
    (s) => s >= 2 ? "qSOFA >=2: higher risk of poor outcome; assess for organ dysfunction"
      : "qSOFA <2: lower risk by this screen",
    "RR >=22, altered mentation, SBP <=100 mmHg; 1 point each");
}
export function computeSirs(input: { score: number }): Result<SepsisResult> {
  return scoreBand(input?.score, 4, "SIRS criteria",
    (s) => s >= 2 ? "SIRS >=2: criteria met (with suspected infection, evaluate for sepsis)"
      : "SIRS <2: criteria not met",
    "Temperature, heart rate, respiratory rate/PaCO2, WBC; 1 point each");
}
export function computeSofaTotal(input: { score: number }): Result<SepsisResult> {
  return scoreBand(input?.score, 24, "SOFA total",
    (s) => s >= 11 ? "very high organ-failure burden"
      : s >= 6 ? "high organ-failure burden"
      : s >= 2 ? "organ dysfunction range (>=2 point rise defines sepsis in Sepsis-3)"
      : "low organ-failure burden",
    "Six organ systems scored 0-4; Sepsis-3 uses an acute rise of >=2 points");
}
