// Ceftaroline 600 mg q12h/q8h dosing, CrCl renal dose-adjustment gate, and neutropenia/Coombs gate (Roadmap D4-389).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCptIndDose(input: { indication?: string }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "absssi_cap";
  if (ind !== "absssi_cap" && ind !== "mrsa_bacteremia") {
    return { ok: false, error: "Unknown indication: must be 'absssi_cap' or 'mrsa_bacteremia'." };
  }
  const dailyMg = ind === "absssi_cap" ? 1200 : 1800;
  const schedule = ind === "absssi_cap" ? "600 mg IV q12h (ABSSSI / CABP)" : "600 mg IV q8h (MRSA bacteremia / salvage)";
  return finiteOk({ ok: true, dailyMg, schedule, tableData: { columns: ["Ceftaroline Dosing", "Value"], rows: [["Indication", ind], ["Daily total", `${String(dailyMg)} mg/day`], ["Schedule", schedule]] } });
}

export function computeCptRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; regimen: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 75;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const regimen = crcl < 15 ? "ESRD/HD: 200 mg IV q12h (post-HD)" : crcl <= 30 ? "CrCl 15-30: 300 mg IV q12h" : crcl <= 50 ? "CrCl 31-50: 400 mg IV q12h" : "STANDARD: 600 mg IV q12h (CrCl > 50)";
  return finiteOk({ ok: true, crClMlMin: crcl, regimen, tableData: { columns: ["Ceftaroline Renal Gate", "Value"], rows: [["CrCl (mL/min)", String(crcl)], ["Regimen", regimen]] } });
}

export function computeCptSafetyGate(input: { durationDays?: number; ancKUl?: number }): Result<{ durationDays: number; ancKUl: number; status: string; tableData: TableData }> {
  const days = input?.durationDays ?? 7;
  const anc = input?.ancKUl ?? 3.2;
  if (!Number.isFinite(days) || days < 1 || days > 180) return { ok: false, error: "Duration must be finite in [1, 180] days." };
  if (!Number.isFinite(anc) || anc < 0 || anc > 50) return { ok: false, error: "ANC must be finite in [0, 50] K/µL." };
  const status = anc < 1.0 ? "HOLD (neutropenia ANC < 1.0 K/µL)" : (days >= 14 || anc < 1.5) ? "MONITOR WEEKLY CBC & COOMBS (>= 14 d neutropenia risk)" : "CONTINUE (routine CBC monitoring)";
  return finiteOk({ ok: true, durationDays: days, ancKUl: anc, status, tableData: { columns: ["Ceftaroline Safety Gate", "Value"], rows: [["Duration (days)", String(days)], ["ANC (K/µL)", anc.toFixed(2)], ["Status", status]] } });
}
