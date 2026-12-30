// Clindamycin dosing, IV concentration & infusion rate calculator (Roadmap D4-309).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeClindaDose(input: { weightKg: number; indication?: "adult" | "peds" }): Result<{ perDoseMg: number; dailyMg: number; schedule: string; tableData: TableData }> {
  const w = input?.weightKg; const ind = input?.indication ?? "adult";
  if (!Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
  if (ind === "adult") return finiteOk({ ok: true, perDoseMg: 600, dailyMg: 1800, schedule: "600 mg IV q8h", tableData: { columns: ["Clindamycin Dosing", "Value"], rows: [["Adult Standard", "600 mg IV q8h (1800 mg/d)"]] } });
  if (ind === "peds") {
    const dailyMg = Math.min(2700, 30 * w);
    const perDoseMg = dailyMg / 3;
    return finiteOk({ ok: true, perDoseMg, dailyMg, schedule: "30 mg/kg/day div q8h (max 2700)", tableData: { columns: ["Clindamycin Dosing", "Value"], rows: [["Pediatric q8h", `${perDoseMg.toFixed(0)} mg (${dailyMg.toFixed(0)} mg/d)`]] } });
  }
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeClindaIvConc(input: { doseMg?: number; volumeMl?: number }): Result<{ concMgMl: number; withinCap: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 600; const v = input?.volumeMl ?? 50;
  if (![d, v].every(Number.isFinite) || d <= 0 || v <= 0) return { ok: false, error: "Dose and volume must be > 0." };
  const concMgMl = d / v;
  const withinCap = concMgMl <= 18;
  return finiteOk({ ok: true, concMgMl, withinCap, tableData: { columns: ["Clindamycin IV Conc", "Value"], rows: [["Concentration", `${concMgMl.toFixed(1)} mg/mL (${withinCap ? "<=18 OK" : ">18 EXCEEDS"})`]] } });
}

export function computeClindaInfusionRate(input: { doseMg?: number; durationMin?: number }): Result<{ rateMgMin: number; withinCap: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 600; const min = input?.durationMin ?? 30;
  if (![d, min].every(Number.isFinite) || d <= 0 || min <= 0) return { ok: false, error: "Dose and duration must be > 0." };
  const rateMgMin = d / min;
  const withinCap = rateMgMin <= 30;
  return finiteOk({ ok: true, rateMgMin, withinCap, tableData: { columns: ["Clindamycin Rate", "Value"], rows: [["Infusion Rate", `${rateMgMin.toFixed(1)} mg/min (${withinCap ? "<=30 OK" : ">30 EXCEEDS"})`]] } });
}
