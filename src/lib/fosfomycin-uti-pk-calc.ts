// Fosfomycin oral/IV dosing, renal CrCl gate & urine/MIC calculator (Roadmap D4-321).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeFosfoRegimen(input: { regimen?: "oral_single" | "oral_complicated" | "iv_systemic" }): Result<{ doseG: number; schedule: string; tableData: TableData }> {
  const r = input?.regimen ?? "oral_single";
  if (r === "oral_single") return finiteOk({ ok: true, doseG: 3, schedule: "3 g PO × 1 dose", tableData: { columns: ["Fosfomycin", "Regimen"], rows: [["Uncomplicated cystitis", "3 g PO × 1 dose"]] } });
  if (r === "oral_complicated") return finiteOk({ ok: true, doseG: 9, schedule: "3 g PO q48–72h × 3 doses", tableData: { columns: ["Fosfomycin", "Regimen"], rows: [["Complicated UTI (total)", "3 g PO q48–72h × 3 (9 g)"]] } });
  if (r === "iv_systemic") return finiteOk({ ok: true, doseG: 12, schedule: "4 g IV q8h (12 g/day)", tableData: { columns: ["Fosfomycin", "Regimen"], rows: [["Systemic IV (CrCl >40)", "4 g IV q8h (12 g/day)"]] } });
  return { ok: false, error: `Unknown regimen "${String(r)}".` };
}

export function computeFosfoRenalGate(input: { crclMlMin: number }): Result<{ ivIntervalHr: number | null; status: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  let ivIntervalHr: number | null = null; let status = "HD/specialist (<10 mL/min)";
  if (c > 40) { ivIntervalHr = 8; status = "4 g IV q8h (CrCl >40)"; }
  else if (c >= 30) { ivIntervalHr = 12; status = "4 g IV q12h (CrCl 30–40)"; }
  else if (c >= 20) { ivIntervalHr = 16; status = "4 g IV q16h (CrCl 20–29)"; }
  else if (c >= 10) { ivIntervalHr = 24; status = "4 g IV q24h (CrCl 10–19)"; }
  return finiteOk({ ok: true, ivIntervalHr, status, tableData: { columns: ["Fosfomycin IV Renal Gate", "Recommendation"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, status]] } });
}

export function computeFosfoUrineMic(input: { urinePeakMgL?: number; micMgL?: number }): Result<{ ratio: number; tableData: TableData }> {
  const peak = input?.urinePeakMgL ?? 2000;
  const mic = input?.micMgL ?? 64;
  if (![peak, mic].every(Number.isFinite) || peak < 0 || mic <= 0) return { ok: false, error: "Require urinePeak >= 0 and MIC > 0." };
  const ratio = peak / mic;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Fosfomycin Urine/MIC", "Value"], rows: [["Urine Cmax / MIC", `${ratio.toFixed(2)}×`]] } });
}
