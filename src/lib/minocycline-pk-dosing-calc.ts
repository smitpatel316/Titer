// Minocycline dosing, IV dilution & fAUC/MIC calculator (Roadmap D4-315).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMinoRegimen(input: { indication?: "standard" | "acinetobacter" }): Result<{ loadMg: number; maintMg: number; dailyMg: number; tableData: TableData }> {
  const ind = input?.indication ?? "standard";
  if (ind === "standard") return finiteOk({ ok: true, loadMg: 200, maintMg: 100, dailyMg: 200, tableData: { columns: ["Minocycline Regimen", "Dose"], rows: [["Standard", "200 mg load, then 100 mg q12h"]] } });
  if (ind === "acinetobacter") return finiteOk({ ok: true, loadMg: 200, maintMg: 200, dailyMg: 400, tableData: { columns: ["Minocycline Regimen", "Dose"], rows: [["High-Dose CRAB", "200 mg IV q12h (400 mg/d)"]] } });
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeMinoIvConc(input: { doseMg?: number; volumeMl?: number; durationMin?: number }): Result<{ concMgMl: number; rateMlHr: number; tableData: TableData }> {
  const d = input?.doseMg ?? 100; const v = input?.volumeMl ?? 500; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const concMgMl = d / v;
  const rateMlHr = (v * 60) / min;
  return finiteOk({ ok: true, concMgMl, rateMlHr, tableData: { columns: ["Minocycline Infusion", "Value"], rows: [["Concentration", `${concMgMl.toFixed(2)} mg/mL`], ["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`]] } });
}

export function computeMinoFaucMic(input: { dailyMg?: number; micMgL?: number; clearanceLh?: number; fu?: number }): Result<{ fAuc24: number; fAucMic: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.dailyMg ?? 200; const mic = input?.micMgL ?? 0.5; const cl = input?.clearanceLh ?? 3.1; const fu = input?.fu ?? 0.24;
  if (![d, mic, cl, fu].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0 || fu <= 0 || fu > 1) return { ok: false, error: "Require positive dose/MIC/CL and 0 < fu <= 1." };
  const fAuc24 = (d / cl) * fu;
  const fAucMic = fAuc24 / mic;
  const targetMet = fAucMic >= 25;
  return finiteOk({ ok: true, fAuc24, fAucMic, targetMet, tableData: { columns: ["Minocycline PK/PD", "Value"], rows: [["fAUC24 (mg·h/L)", fAuc24.toFixed(2)], ["fAUC24 / MIC", `${fAucMic.toFixed(1)} (${targetMet ? "Target >=25 met" : "Below 25"})`]] } });
}
