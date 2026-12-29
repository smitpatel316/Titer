// Activities-of-daily-living score bands: Barthel index, Katz ADL
// and Lawton IADL (Roadmap D4-205).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface AdlResult { band: string; tableData: TableData }
function adl(v: number, max: number, label: string, bands: (s: number) => string,
    assumptions: string): Result<AdlResult> {
  if (!Number.isInteger(v) || v < 0 || v > max)
    return { ok: false, error: `${label} score must be an integer 0-${max}.` };
  const band = bands(v);
  return { ok: true, band, tableData: {
    columns: [`${label} band`, "Value"],
    rows: [["Band", band], ["Assumptions", assumptions]] } };
}
export function computeBarthel(input: { score: number }): Result<AdlResult> {
  return adl(input?.score, 100, "Barthel index",
    (s) => s >= 95 ? "independent (95-100)"
      : s >= 75 ? "slight dependence (75-94)"
      : s >= 50 ? "moderate dependence (50-74)"
      : s >= 25 ? "severe dependence (25-49)" : "total dependence (0-24)",
    "10 ADL items scored to 100; common dependence bands shown");
}
export function computeKatzAdl(input: { score: number }): Result<AdlResult> {
  return adl(input?.score, 6, "Katz ADL",
    (s) => s === 6 ? "full function (6/6)"
      : s >= 4 ? "moderate impairment (4-5/6)" : "severe functional impairment (<=3/6)",
    "Bathing, dressing, toileting, transferring, continence, feeding");
}
export function computeLawtonIadl(input: { score: number }): Result<AdlResult> {
  return adl(input?.score, 8, "Lawton IADL",
    (s) => s === 8 ? "independent in all IADLs (8/8)"
      : s >= 5 ? "needs help with some IADLs (5-7/8)" : "needs help with most IADLs (<=4/8)",
    "Telephone, shopping, food preparation, housekeeping, laundry, transport, medications, finances");
}
