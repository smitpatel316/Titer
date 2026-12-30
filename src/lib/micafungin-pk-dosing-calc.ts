// Micafungin echinocandin dosing & AUC/MIC calculator (Roadmap D4-297).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMicafunginDose(input: { weightKg: number; indication?: "candidemia" | "esophageal" | "prophylaxis" }): Result<{ doseMg: number; regimenLabel: string; tableData: TableData }> {
  const w = input?.weightKg; const ind = input?.indication ?? "candidemia";
  if (!Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
  let doseMg = 100; let regimenLabel = "Adult flat q24h";
  if (ind === "candidemia") {
    if (w <= 40) { doseMg = Math.min(100, 2 * w); regimenLabel = "Pediatric 2 mg/kg q24h (max 100 mg)"; }
    else doseMg = 100;
  } else if (ind === "esophageal") {
    if (w <= 40) { doseMg = Math.min(150, 3 * w); regimenLabel = "Pediatric 3 mg/kg q24h (max 150 mg)"; }
    else doseMg = 150;
  } else if (ind === "prophylaxis") {
    if (w <= 40) { doseMg = Math.min(50, 1 * w); regimenLabel = "Pediatric 1 mg/kg q24h (max 50 mg)"; }
    else doseMg = 50;
  } else {
    return { ok: false, error: `Unknown indication "${String(ind)}".` };
  }
  return finiteOk({ ok: true, doseMg, regimenLabel, tableData: { columns: ["Micafungin Dosing", "Value"], rows: [["Daily Dose", `${doseMg.toFixed(0)} mg IV q24h`], ["Regimen", regimenLabel]] } });
}

export function computeMicafunginInfusion(input: { doseMg: number; volumeMl?: number; durationMin?: number }): Result<{ rateMlHr: number; concMgMl: number; tableData: TableData }> {
  const d = input?.doseMg; const v = input?.volumeMl ?? 100; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const rateMlHr = (v / min) * 60;
  const concMgMl = d / v;
  return finiteOk({ ok: true, rateMlHr, concMgMl, tableData: { columns: ["Micafungin Infusion", "Value"], rows: [["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`], ["Concentration", `${concMgMl.toFixed(2)} mg/mL`]] } });
}

export function computeMicafunginAucMic(input: { doseMg?: number; micMgL?: number; clearanceLh?: number }): Result<{ auc24: number; aucMicRatio: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 100; const mic = input?.micMgL ?? 0.03; const cl = input?.clearanceLh ?? 0.72;
  if (![d, mic, cl].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0) return { ok: false, error: "Dose, MIC, and clearance must be > 0." };
  const auc24 = d / cl;
  const aucMicRatio = auc24 / mic;
  const targetMet = aucMicRatio >= 3000;
  return finiteOk({ ok: true, auc24, aucMicRatio, targetMet, tableData: { columns: ["Micafungin PK/PD", "Value"], rows: [["AUC24 (mg·h/L)", auc24.toFixed(1)], ["AUC24 / MIC", `${aucMicRatio.toFixed(0)} (${targetMet ? "Target >=3000 met" : "Below 3000"})`]] } });
}
