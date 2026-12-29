// Non-invasive liver fibrosis score bands: FIB-4, APRI and the NAFLD
// fibrosis score (NFS) (Roadmap D4-193).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface FibrosisResult { band: string; tableData: TableData }
export function computeFib4(input: { fib4: number }): Result<FibrosisResult> {
  const v = input?.fib4;
  if (!Number.isFinite(v) || v < 0) return { ok: false, error: "FIB-4 must be non-negative." };
  const band = v < 1.45 ? "low probability of advanced fibrosis"
    : v <= 3.25 ? "indeterminate" : "high probability of advanced fibrosis";
  return { ok: true, band, tableData: {
    columns: ["FIB-4 band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "FIB-4 <1.45 low, 1.45-3.25 indeterminate, >3.25 high (age-adjusted cutoffs may apply)"]] } };
}
export function computeApri(input: { apri: number }): Result<FibrosisResult> {
  const v = input?.apri;
  if (!Number.isFinite(v) || v < 0) return { ok: false, error: "APRI must be non-negative." };
  const band = v < 0.5 ? "low probability of significant fibrosis"
    : v <= 1.0 ? "indeterminate" : "high probability of significant fibrosis/cirrhosis range";
  return { ok: true, band, tableData: {
    columns: ["APRI band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "APRI <0.5 low, 0.5-1.0 indeterminate, >1.0 high"]] } };
}
export function computeNfs(input: { nfs: number }): Result<FibrosisResult> {
  const v = input?.nfs;
  if (!Number.isFinite(v)) return { ok: false, error: "NAFLD fibrosis score must be finite." };
  const band = v < -1.455 ? "low probability of advanced fibrosis"
    : v <= 0.676 ? "indeterminate" : "high probability of advanced fibrosis";
  return { ok: true, band, tableData: {
    columns: ["NAFLD fibrosis score band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "NFS <-1.455 low, -1.455 to 0.676 indeterminate, >0.676 high"]] } };
}
