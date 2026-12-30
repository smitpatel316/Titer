// Amikacin NTM 15 mg/kg daily / 25 mg/kg TIW dosing, peak/trough TDM, and audiometry/renal gate (Roadmap D4-379).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAmkNtmDose(input: { weightKg?: number; schedule?: string }): Result<{ doseMg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const sched = input?.schedule ?? "tiw";
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (sched !== "daily" && sched !== "tiw") return { ok: false, error: "Unknown schedule: must be 'daily' or 'tiw'." };
  const raw = sched === "daily" ? wt * 15 : wt * 25;
  const cap = sched === "daily" ? 1000 : 1500;
  const doseMg = Math.min(cap, Math.round(raw / 50) * 50);
  return finiteOk({ ok: true, doseMg, schedule: sched, tableData: { columns: ["Amikacin NTM Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Schedule", sched], ["Dose (50 mg step)", `${doseMg} mg`]] } });
}

export function computeAmkTdmGate(input: { peakUgMl?: number; troughUgMl?: number }): Result<{ peakUgMl: number; troughUgMl: number; status: string; tableData: TableData }> {
  const pk = input?.peakUgMl ?? 42;
  const tr = input?.troughUgMl ?? 1.5;
  if (!Number.isFinite(pk) || pk < 0 || pk > 150) return { ok: false, error: "Peak must be finite in [0, 150] µg/mL." };
  if (!Number.isFinite(tr) || tr < 0 || tr > 40) return { ok: false, error: "Trough must be finite in [0, 40] µg/mL." };
  const status = tr >= 5 ? "HOLD (trough >= 5 µg/mL — nephro/ototoxicity risk)" : pk < 35 ? "SUBTHERAPEUTIC (peak < 35 µg/mL)" : pk > 80 ? "HIGH PEAK (> 80 µg/mL — reduce dose)" : "TARGET (adequate peak & safe trough < 5)";
  return finiteOk({ ok: true, peakUgMl: pk, troughUgMl: tr, status, tableData: { columns: ["Amikacin NTM TDM Gate", "Value"], rows: [["Peak (µg/mL)", pk.toFixed(1)], ["Trough (µg/mL)", tr.toFixed(2)], ["Status", status]] } });
}

export function computeAmkSafetyGate(input: { scrRiseMgDl?: number; hearingShiftDb?: number }): Result<{ scrRiseMgDl: number; hearingShiftDb: number; status: string; tableData: TableData }> {
  const scr = input?.scrRiseMgDl ?? 0.1;
  const db = input?.hearingShiftDb ?? 0;
  if (!Number.isFinite(scr) || scr < 0 || scr > 10) return { ok: false, error: "SCr rise must be finite in [0, 10] mg/dL." };
  if (!Number.isFinite(db) || db < 0 || db > 100) return { ok: false, error: "Hearing shift must be finite in [0, 100] dB." };
  const status = (scr >= 0.5 || db >= 20) ? "HOLD (AKI or >= 20 dB audiometry shift)" : (scr >= 0.3 || db >= 10) ? "MONITOR CLOSELY (repeat Cr & audiology)" : "CONTINUE (monthly audiometry & weekly Cr)";
  return finiteOk({ ok: true, scrRiseMgDl: scr, hearingShiftDb: db, status, tableData: { columns: ["Amikacin Safety Gate", "Value"], rows: [["SCr rise (mg/dL)", scr.toFixed(2)], ["Audiometry shift (dB)", db.toFixed(0)], ["Status", status]] } });
}
