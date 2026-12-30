// Tigecycline dosing, infusion cap & fAUC/MIC calculator (Roadmap D4-311).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTigeRegimen(input: { modeName?: "standard" | "high-dose" | "child-pugh-c" }): Result<{ loadMg: number; maintMg: number; dailyMg: number; tableData: TableData }> {
  const m = input?.modeName ?? "standard";
  if (m === "standard") return finiteOk({ ok: true, loadMg: 100, maintMg: 50, dailyMg: 100, tableData: { columns: ["Tigecycline Regimen", "Dose"], rows: [["Standard", "100 mg load, then 50 mg q12h"]] } });
  if (m === "high-dose") return finiteOk({ ok: true, loadMg: 200, maintMg: 100, dailyMg: 200, tableData: { columns: ["Tigecycline Regimen", "Dose"], rows: [["High-Dose (off-label)", "200 mg load, then 100 mg q12h"]] } });
  if (m === "child-pugh-c") return finiteOk({ ok: true, loadMg: 100, maintMg: 25, dailyMg: 50, tableData: { columns: ["Tigecycline Regimen", "Dose"], rows: [["Child-Pugh C", "100 mg load, then 25 mg q12h"]] } });
  return { ok: false, error: `Unknown regimen "${String(m)}".` };
}

export function computeTigeInfusionRate(input: { doseMg?: number; volumeMl?: number; durationMin?: number }): Result<{ concMgMl: number; rateMlHr: number; withinCap: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 50; const v = input?.volumeMl ?? 100; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const concMgMl = d / v;
  const rateMlHr = (v * 60) / min;
  const withinCap = concMgMl <= 1.0;
  return finiteOk({ ok: true, concMgMl, rateMlHr, withinCap, tableData: { columns: ["Tigecycline Infusion", "Value"], rows: [["Concentration", `${concMgMl.toFixed(2)} mg/mL (${withinCap ? "<=1.0 OK" : ">1.0 EXCEEDS"})`], ["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`]] } });
}

export function computeTigeFaucMic(input: { dailyMg?: number; micMgL?: number; clearanceLh?: number; fu?: number }): Result<{ fAuc24: number; fAucMic: number; tableData: TableData }> {
  const d = input?.dailyMg ?? 100; const mic = input?.micMgL ?? 0.5; const cl = input?.clearanceLh ?? 19.2; const fu = input?.fu ?? 0.2;
  if (![d, mic, cl, fu].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0 || fu <= 0 || fu > 1) return { ok: false, error: "Require positive dose/MIC/CL and 0 < fu <= 1." };
  const fAuc24 = (d / cl) * fu;
  const fAucMic = fAuc24 / mic;
  return finiteOk({ ok: true, fAuc24, fAucMic, tableData: { columns: ["Tigecycline PK/PD", "Value"], rows: [["fAUC24 (mg·h/L)", fAuc24.toFixed(2)], ["fAUC24 / MIC", fAucMic.toFixed(2)]] } });
}
