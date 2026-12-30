// Statin intensity classification by daily dose for atorvastatin,
// rosuvastatin and simvastatin (ACC/AHA) (Roadmap D4-202).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface StatinResult { band: string; tableData: TableData }
function statin(mg: number, drug: string, high: number, moderate: number): Result<StatinResult> {
  if (!Number.isFinite(mg) || mg < 0 || mg > 1000)
    return { ok: false, error: `${drug} dose must lie in [0, 1000] mg/day.` };
  const band = mg === 0 ? "no statin dose"
    : mg >= high ? `high intensity (>=${high} mg lowers LDL-C >=50%)`
    : mg >= moderate ? `moderate intensity (${moderate}-${high - 1} mg lowers LDL-C 30-49%)`
    : `low intensity (<${moderate} mg lowers LDL-C <30%)`;
  return { ok: true, band, tableData: {
    columns: [`${drug} intensity`, "Value"],
    rows: [["Band", band],
      ["Assumptions", "ACC/AHA intensity categories by expected LDL-C reduction; check current guideline and interactions"]] } };
}
export function computeAtorvastatinIntensity(input: { mgPerDay: number }): Result<StatinResult> {
  return statin(input?.mgPerDay, "Atorvastatin", 40, 10);
}
export function computeRosuvastatinIntensity(input: { mgPerDay: number }): Result<StatinResult> {
  return statin(input?.mgPerDay, "Rosuvastatin", 20, 5);
}
export function computeSimvastatinIntensity(input: { mgPerDay: number }): Result<StatinResult> {
  // Simvastatin has no high-intensity dose in ACC/AHA table; 80 mg is
  // restricted, so high threshold is set above the usual range.
  const mg = input?.mgPerDay;
  if (!Number.isFinite(mg) || mg < 0 || mg > 1000)
    return { ok: false, error: "Simvastatin dose must lie in [0, 1000] mg/day." };
  const band = mg === 0 ? "no statin dose"
    : mg >= 80 ? "80 mg: restricted dose (myopathy risk); not a routine high-intensity option"
    : mg >= 20 ? "moderate intensity (20-40 mg lowers LDL-C 30-49%)"
    : "low intensity (10 mg lowers LDL-C <30%)";
  return { ok: true, band, tableData: {
    columns: ["Simvastatin intensity", "Value"],
    rows: [["Band", band],
      ["Assumptions", "ACC/AHA: simvastatin 20-40 mg moderate, 10 mg low; 80 mg restricted to prior tolerant users"]] } };
}
