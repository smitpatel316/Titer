// Streptomycin 15 mg/kg TB dosing, CrCl renal interval gate, and trough/ototoxicity gate (Roadmap D4-377).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeStmWeightDose(input: { weightKg?: number; ageYr?: number }): Result<{ doseMg: number; maxCapMg: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const age = input?.ageYr ?? 45;
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (!Number.isFinite(age) || !Number.isInteger(age) || age < 18 || age > 110) return { ok: false, error: "Age must be an integer in [18, 110] years." };
  const maxCapMg = age >= 60 ? 750 : 1000;
  const doseMg = Math.min(maxCapMg, Math.round(wt * 15));
  return finiteOk({ ok: true, doseMg, maxCapMg, tableData: { columns: ["Streptomycin Dosing", "Value"], rows: [["Weight (kg)", `${wt}`], ["Age (yr)", `${age}`], ["Age cap (mg)", `${maxCapMg} mg`], ["Dose (15 mg/kg)", `${doseMg} mg`]] } });
}

export function computeStmRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; schedule: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 75;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const schedule = crcl < 30 ? "TIW (12-15 mg/kg 2-3x/week for CrCl < 30)" : crcl < 50 ? "EXTENDED (q48h + trough TDM)" : "DAILY (15 mg/kg once daily)";
  return finiteOk({ ok: true, crClMlMin: crcl, schedule, tableData: { columns: ["Streptomycin Renal Gate", "Value"], rows: [["CrCl (mL/min)", `${crcl}`], ["Schedule", schedule]] } });
}

export function computeStmOtoGate(input: { troughUgMl?: number; tinnitus?: string }): Result<{ troughUgMl: number; tinnitus: string; status: string; tableData: TableData }> {
  const tr = input?.troughUgMl ?? 1.2;
  const tin = input?.tinnitus ?? "none";
  if (!Number.isFinite(tr) || tr < 0 || tr > 30) return { ok: false, error: "Trough must be finite in [0, 30] µg/mL." };
  if (tin !== "none" && tin !== "mild" && tin !== "severe") {
    return { ok: false, error: "Unknown tinnitus: must be 'none', 'mild', or 'severe'." };
  }
  const status = (tr >= 5 || tin === "severe") ? "HOLD (ototoxicity or trough >= 5 µg/mL)" : (tr >= 2 || tin === "mild") ? "EXTEND INTERVAL & AUDIOMETRY" : "CONTINUE (trough < 2 µg/mL, monthly audiometry)";
  return finiteOk({ ok: true, troughUgMl: tr, tinnitus: tin, status, tableData: { columns: ["Streptomycin Ototoxicity Gate", "Value"], rows: [["Trough (µg/mL)", `${tr}`], ["Tinnitus/Vestibular", tin], ["Status", status]] } });
}
