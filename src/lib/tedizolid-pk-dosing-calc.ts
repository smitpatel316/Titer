// Tedizolid oxazolidinone dosing, infusion & fAUC/MIC calculator (Roadmap D4-313).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTediRegimen(input: { route?: "iv" | "po" }): Result<{ doseMg: number; days: number; totalMg: number; tableData: TableData }> {
  const route = input?.route ?? "iv";
  if (route !== "iv" && route !== "po") return { ok: false, error: `Unknown route "${String(route)}".` };
  return finiteOk({ ok: true, doseMg: 200, days: 6, totalMg: 1200, tableData: { columns: ["Tedizolid Regimen", "Value"], rows: [[route.toUpperCase() + " Standard", "200 mg q24h × 6 days (1200 mg total)"]] } });
}

export function computeTediInfusionRate(input: { doseMg?: number; volumeMl?: number; durationMin?: number }): Result<{ rateMlHr: number; concMgMl: number; tableData: TableData }> {
  const d = input?.doseMg ?? 200; const v = input?.volumeMl ?? 250; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const rateMlHr = (v * 60) / min;
  const concMgMl = d / v;
  return finiteOk({ ok: true, rateMlHr, concMgMl, tableData: { columns: ["Tedizolid Infusion", "Value"], rows: [["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`], ["Concentration", `${concMgMl.toFixed(2)} mg/mL`]] } });
}

export function computeTediFaucMic(input: { dailyMg?: number; micMgL?: number; clearanceLh?: number; fu?: number }): Result<{ fAuc24: number; fAucMic: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.dailyMg ?? 200; const mic = input?.micMgL ?? 0.5; const cl = input?.clearanceLh ?? 6.7; const fu = input?.fu ?? 0.15;
  if (![d, mic, cl, fu].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0 || fu <= 0 || fu > 1) return { ok: false, error: "Require positive dose/MIC/CL and 0 < fu <= 1." };
  const fAuc24 = (d / cl) * fu;
  const fAucMic = fAuc24 / mic;
  const targetMet = fAucMic >= 3;
  return finiteOk({ ok: true, fAuc24, fAucMic, targetMet, tableData: { columns: ["Tedizolid PK/PD", "Value"], rows: [["fAUC24 (mg·h/L)", fAuc24.toFixed(2)], ["fAUC24 / MIC", `${fAucMic.toFixed(2)} (${targetMet ? "Target >=3 met" : "Below 3"})`]] } });
}
