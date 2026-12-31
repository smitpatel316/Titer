// Clindamycin dosing, IV concentration & infusion rate calculator (Roadmap D4-309).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

// Sweep198 M2: the adult regimen is a fixed dose and does not use
// weight, so a stale/blank/invalid weight must not block it (mirrors
// the doxycycline fix, at calc level). Weight is validated only for peds.
export function computeClindaDose(input: { weightKg?: number; indication?: "adult" | "peds" }): Result<{ perDoseMg: number; dailyMg: number; capped: boolean; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "adult";
  if (ind === "adult") return finiteOk({ ok: true, perDoseMg: 600, dailyMg: 1800, capped: false, schedule: "600 mg IV q8h", tableData: { columns: ["Clindamycin Dosing", "Value"], rows: [["Adult Standard", "600 mg IV q8h (1800 mg/d)"]] } });
  if (ind === "peds") {
    const w = input?.weightKg;
    if (typeof w !== "number" || !Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
    const uncappedMg = 30 * w;
    const dailyMg = Math.min(2700, uncappedMg);
    const capped = uncappedMg > 2700;
    const perDoseMg = dailyMg / 3;
    // LM2: disclose when the 2700 mg/d cap binds. LM3: weight-only —
    // no age floor/band is applied; say so instead of implying eligibility.
    return finiteOk({ ok: true, perDoseMg, dailyMg, capped, schedule: "30 mg/kg/day div q8h (max 2700)", tableData: { columns: ["Clindamycin Dosing", "Value"], rows: [["Pediatric q8h", `${perDoseMg.toFixed(0)} mg (${dailyMg.toFixed(0)} mg/d)${capped ? " (capped at 2700 mg/d)" : ""}`], ["Note", "Weight-based only: no age floor/band applied — verify age eligibility against current labeling."]] } });
  }
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeClindaIvConc(input: { doseMg?: number; volumeMl?: number }): Result<{ concMgMl: number; withinCap: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 600; const v = input?.volumeMl ?? 50;
  if (![d, v].every(Number.isFinite) || d <= 0 || v <= 0) return { ok: false, error: "Dose and volume must be > 0." };
  const concMgMl = d / v;
  const withinCap = concMgMl <= 18;
  return finiteOk({ ok: true, concMgMl, withinCap, tableData: { columns: ["Clindamycin IV Conc", "Value"], rows: [["Dose", `${d} mg in ${v} mL`], ["Concentration", `${concMgMl.toFixed(1)} mg/mL (${withinCap ? "<=18 OK" : ">18 EXCEEDS"})`]] } });
}

export function computeClindaInfusionRate(input: { doseMg?: number; durationMin?: number }): Result<{ rateMgMin: number; withinCap: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 600; const min = input?.durationMin ?? 30;
  if (![d, min].every(Number.isFinite) || d <= 0 || min <= 0) return { ok: false, error: "Dose and duration must be > 0." };
  const rateMgMin = d / min;
  const withinCap = rateMgMin <= 30;
  return finiteOk({ ok: true, rateMgMin, withinCap, tableData: { columns: ["Clindamycin Rate", "Value"], rows: [["Dose", `${d} mg over ${min} min`], ["Infusion Rate", `${rateMgMin.toFixed(1)} mg/min (${withinCap ? "<=30 OK" : ">30 EXCEEDS"})`]] } });
}
