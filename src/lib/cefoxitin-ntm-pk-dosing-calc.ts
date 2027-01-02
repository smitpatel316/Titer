// Cefoxitin NTM 200 mg/kg/day (cap 12 g/day) dosing, CrCl renal interval gate, and cytopenia/LFT gate (Roadmap D4-387).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCfxNtmDose(input: { weightKg?: number; divider?: string }): Result<{ dailyMg: number; perDoseMg: number; dosesPerDay: number; deliveredDailyMg: number; divider: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const div = input?.divider ?? "q8h";
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (div !== "q8h" && div !== "q6h") return { ok: false, error: "Unknown divider: must be 'q8h' or 'q6h'." };
  const dailyMg = Math.min(12000, wt * 200);
  const dosesPerDay = div === "q8h" ? 3 : 4;
  const perDoseMg = Math.round(dailyMg / dosesPerDay);
  const deliveredDailyMg = perDoseMg * dosesPerDay;
  return finiteOk({ ok: true, dailyMg, perDoseMg, dosesPerDay, deliveredDailyMg, divider: div, tableData: { columns: ["Cefoxitin NTM Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Schedule", div], ["Daily total (200 mg/kg/day, cap 12 g, exact)", `${String(Number(dailyMg.toFixed(2)))} mg/day`], ["Per dose (nearest mg)", `${String(perDoseMg)} mg ${div} x ${String(dosesPerDay)} = ${String(deliveredDailyMg)} mg/day delivered vs ${String(Number(dailyMg.toFixed(2)))} mg/day exact target`]] } });
}

export function computeCfxRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; schedule: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 80;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const schedule = crcl < 10 ? "EXTEND TO q24-48h (1-2 g after HD)" : crcl < 30 ? "EXTEND TO q12-24h (CrCl 10-29)" : crcl < 50 ? "EXTEND TO q8-12h (CrCl 30-49)" : "STANDARD q6-8h (CrCl >= 50)";
  return finiteOk({ ok: true, crClMlMin: crcl, schedule, tableData: { columns: ["Cefoxitin Renal Gate", "Value"], rows: [["CrCl (mL/min)", crcl.toFixed(1)], ["Schedule", schedule]] } });
}

export function computeCfxSafetyGate(input: { ancKUl?: number; altUln?: number }): Result<{ ancKUl: number; altUln: number; status: string; tableData: TableData }> {
  const anc = input?.ancKUl ?? 2.8;
  const alt = input?.altUln ?? 1.1;
  if (!Number.isFinite(anc) || anc < 0 || anc > 50) return { ok: false, error: "ANC must be finite in [0, 50] K/µL." };
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN must be finite in [0, 50]." };
  const status = (anc < 1.0 || alt >= 5) ? "HOLD (neutropenia ANC < 1.0 or severe hepatotoxicity)" : (anc < 1.5 || alt >= 3) ? "MONITOR WEEKLY (repeat CBC & LFTs)" : "CONTINUE (routine weekly CBC & LFTs)";
  return finiteOk({ ok: true, ancKUl: anc, altUln: alt, status, tableData: { columns: ["Cefoxitin Safety Gate", "Value"], rows: [["ANC (K/µL)", anc.toFixed(2)], ["ALT (x ULN)", alt.toFixed(2)], ["Status", status]] } });
}
