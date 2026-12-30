// Doxycycline dosing, IV concentration & fAUC/MIC calculator (Roadmap D4-307).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDoxyRegimen(input: { weightKg?: number; indication?: "adult" | "peds" }): Result<{ perDoseMg: number; dailyMg: number; schedule: string; tableData: TableData }> {
  const w = input?.weightKg ?? 70; const ind = input?.indication ?? "adult";
  if (!Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
  if (ind === "adult") return finiteOk({ ok: true, perDoseMg: 100, dailyMg: 200, schedule: "100 mg q12h", tableData: { columns: ["Doxycycline Regimen", "Dose"], rows: [["Adult Standard", "100 mg PO/IV q12h (200 mg/d)"]] } });
  if (ind === "peds") {
    const perDoseMg = Math.min(100, 2.2 * w);
    const dailyMg = perDoseMg * 2;
    return finiteOk({ ok: true, perDoseMg, dailyMg, schedule: "2.2 mg/kg q12h (max 100 mg)", tableData: { columns: ["Doxycycline Regimen", "Dose"], rows: [["Pediatric Dose", `${perDoseMg.toFixed(1)} mg q12h (${dailyMg.toFixed(1)} mg/d)`]] } });
  }
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeDoxyIvConc(input: { doseMg?: number; volumeMl?: number }): Result<{ concMgMl: number; withinWindow: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 100; const v = input?.volumeMl ?? 250;
  if (![d, v].every(Number.isFinite) || d <= 0 || v <= 0) return { ok: false, error: "Dose and volume must be > 0." };
  const concMgMl = d / v;
  const withinWindow = concMgMl >= 0.1 && concMgMl <= 1.0;
  return finiteOk({ ok: true, concMgMl, withinWindow, tableData: { columns: ["Doxycycline IV Conc", "Value"], rows: [["Concentration", `${concMgMl.toFixed(2)} mg/mL (${withinWindow ? "OK 0.1-1.0" : "OUT OF RANGE"})`]] } });
}

export function computeDoxyFaucMic(input: { dailyMg?: number; micMgL?: number; clearanceLh?: number; fu?: number }): Result<{ fAuc24: number; fAucMic: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.dailyMg ?? 200; const mic = input?.micMgL ?? 0.25; const cl = input?.clearanceLh ?? 2.8; const fu = input?.fu ?? 0.1;
  if (![d, mic, cl, fu].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0 || fu <= 0 || fu > 1) return { ok: false, error: "Require positive dose/MIC/CL and 0 < fu <= 1." };
  const fAuc24 = (d / cl) * fu;
  const fAucMic = fAuc24 / mic;
  const targetMet = fAucMic >= 25;
  return finiteOk({ ok: true, fAuc24, fAucMic, targetMet, tableData: { columns: ["Doxycycline PK/PD", "Value"], rows: [["fAUC24 (mg·h/L)", fAuc24.toFixed(2)], ["fAUC24 / MIC", `${fAucMic.toFixed(1)} (${targetMet ? "Target >=25 met" : "Below 25"})`]] } });
}
