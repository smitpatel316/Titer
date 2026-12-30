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

export function computeFosfoRenalGate(input: { crclMlMin: number }): Result<{ ivIntervalHr: number | null; dailyDosePct: number; dailyDoseG: number; status: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  // IV fosfomycin SmPC: renal adjustment is a percentage of the normal
  // daily dose in divided doses (base here 12 g/day = 4 g q8h), not
  // keeping 4 g and stretching the interval. No adjustment at CrCl >= 40.
  let dailyDosePct = 20; let divided = "1–2 divided doses";
  if (c >= 40) { dailyDosePct = 100; divided = "2–3 divided doses"; }
  else if (c >= 30) { dailyDosePct = 70; divided = "2–3 divided doses"; }
  else if (c >= 20) { dailyDosePct = 60; divided = "2–3 divided doses"; }
  else if (c >= 10) { dailyDosePct = 40; divided = "2–3 divided doses"; }
  const dailyDoseG = (12 * dailyDosePct) / 100;
  const ivIntervalHr: number | null = dailyDosePct === 100 ? 8 : null;
  const status = `${dailyDosePct}% of daily dose (${dailyDoseG.toFixed(1)} g/day in ${divided})` +
    (c < 10 ? "; on chronic HD give 2 g after each session" : "");
  const rows: string[][] = [[`CrCl ${c.toFixed(0)} mL/min`, status]];
  if (dailyDosePct < 100) rows.push(["Loading dose", "Double the first (maintenance) dose, max 8 g"]);
  return finiteOk({ ok: true, ivIntervalHr, dailyDosePct, dailyDoseG, status, tableData: { columns: ["Fosfomycin IV Renal Gate", "Recommendation"], rows } });
}

export function computeFosfoUrineMic(input: { urinePeakMgL?: number; micMgL?: number }): Result<{ ratio: number; tableData: TableData }> {
  const peak = input?.urinePeakMgL ?? 2000;
  const mic = input?.micMgL ?? 64;
  if (![peak, mic].every(Number.isFinite) || peak < 0 || mic <= 0) return { ok: false, error: "Require urinePeak >= 0 and MIC > 0." };
  const ratio = peak / mic;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Fosfomycin Urine/MIC", "Value"], rows: [["Urine Cmax / MIC", `${ratio.toFixed(2)}×`]] } });
}
