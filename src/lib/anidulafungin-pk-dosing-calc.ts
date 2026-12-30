// Anidulafungin echinocandin dosing & infusion cap calculator (Roadmap D4-299).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAnidulafunginDose(input: { indication?: "candidemia" | "esophageal" }): Result<{ loadMg: number; maintMg: number; tableData: TableData }> {
  const ind = input?.indication ?? "candidemia";
  let loadMg = 200; let maintMg = 100;
  if (ind === "esophageal") { loadMg = 100; maintMg = 50; }
  else if (ind !== "candidemia") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  return finiteOk({ ok: true, loadMg, maintMg, tableData: { columns: ["Anidulafungin Regimen", "Dose"], rows: [["Day 1 Loading", `${loadMg} mg IV`], ["Maintenance q24h", `${maintMg} mg IV`]] } });
}

export function computeAnidulafunginInfusion(input: { doseMg: number; volumeMl?: number; durationMin?: number }): Result<{ rateMgMin: number; rateMlHr: number; withinCap: boolean; tableData: TableData }> {
  const d = input?.doseMg; const v = input?.volumeMl ?? 130; const min = input?.durationMin ?? 95;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const rateMgMin = d / min;
  const rateMlHr = (v / min) * 60;
  const withinCap = rateMgMin <= 1.1;
  return finiteOk({ ok: true, rateMgMin, rateMlHr, withinCap, tableData: { columns: ["Anidulafungin Infusion", "Value"], rows: [["Rate (mg/min)", `${rateMgMin.toFixed(2)} (${withinCap ? "<=1.1 OK" : ">1.1 EXCEEDS"})`], ["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`]] } });
}

export function computeAnidulafunginAucMic(input: { doseMg?: number; micMgL?: number; clearanceLh?: number }): Result<{ auc24: number; aucMicRatio: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 100; const mic = input?.micMgL ?? 0.03; const cl = input?.clearanceLh ?? 0.94;
  if (![d, mic, cl].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0) return { ok: false, error: "Dose, MIC, and clearance must be > 0." };
  const auc24 = d / cl;
  const aucMicRatio = auc24 / mic;
  const targetMet = aucMicRatio >= 3000;
  return finiteOk({ ok: true, auc24, aucMicRatio, targetMet, tableData: { columns: ["Anidulafungin PK/PD", "Value"], rows: [["AUC24 (mg·h/L)", auc24.toFixed(1)], ["AUC24 / MIC", `${aucMicRatio.toFixed(0)} (${targetMet ? "Target >=3000 met" : "Below 3000"})`]] } });
}
