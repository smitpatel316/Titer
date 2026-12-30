// Omadacycline IV/PO CABP/ABSSSI regimens, tablets & fasting gate (Roadmap D4-335).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeOmadaRegimen(input: { regimen?: "absssi_iv_po" | "absssi_po_only" | "cabp_iv_po" }): Result<{ loadMg: number; maintPoMg: number; schedule: string; tableData: TableData }> {
  const r = input?.regimen ?? "absssi_po_only";
  if (r === "absssi_po_only") return finiteOk({ ok: true, loadMg: 450, maintPoMg: 300, schedule: "450 mg PO q24h ×2d, then 300 mg PO q24h", tableData: { columns: ["Omadacycline", "Regimen"], rows: [["ABSSSI PO-only", "450 mg ×2d then 300 mg q24h"]] } });
  if (r === "absssi_iv_po") return finiteOk({ ok: true, loadMg: 200, maintPoMg: 300, schedule: "200 mg IV ×1 (or 100 mg q12h ×2), then 100 mg IV / 300 mg PO q24h", tableData: { columns: ["Omadacycline", "Regimen"], rows: [["ABSSSI IV->PO", "200 mg IV load -> 300 mg PO q24h"]] } });
  if (r === "cabp_iv_po") return finiteOk({ ok: true, loadMg: 200, maintPoMg: 300, schedule: "200 mg IV ×1, then 100 mg IV / 300 mg PO q24h", tableData: { columns: ["Omadacycline", "Regimen"], rows: [["CABP IV->PO", "200 mg IV load -> 300 mg PO q24h"]] } });
  return { ok: false, error: `Unknown regimen "${String(r)}".` };
}

export function computeOmadaCourseTabs(input: { totalDays?: number; poOnly?: boolean }): Result<{ tablets150: number; tableData: TableData }> {
  const d = input?.totalDays ?? 7;
  if (!Number.isFinite(d) || !Number.isInteger(d) || d < 2) return { ok: false, error: "Total days must be an integer >= 2." };
  const tablets150 = input?.poOnly ? 2 * 3 + (d - 2) * 2 : (d - 1) * 2;
  return finiteOk({ ok: true, tablets150, tableData: { columns: ["Omadacycline Tablets", "Count"], rows: [[`${d}-day PO (${input?.poOnly ? "PO-only" : "after IV load"})`, `${tablets150} × 150 mg tabs`]] } });
}

export function computeOmadaFastingGate(input: { hoursFastPre?: number; hoursFastPost?: number }): Result<{ okWindow: boolean; status: string; tableData: TableData }> {
  const pre = input?.hoursFastPre ?? 4;
  const post = input?.hoursFastPost ?? 2;
  if (![pre, post].every(Number.isFinite) || pre < 0 || post < 0) return { ok: false, error: "Fasting hours must be finite and >= 0." };
  const okWindow = pre >= 4 && post >= 2;
  const status = okWindow ? "PASS (4h pre / 2h post met)" : "FAIL (need >=4h pre, >=2h post)";
  return finiteOk({ ok: true, okWindow, status, tableData: { columns: ["Omadacycline Fasting Gate", "Status"], rows: [[`${pre}h pre / ${post}h post`, status]] } });
}
