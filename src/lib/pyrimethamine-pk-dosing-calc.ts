// Pyrimethamine weight-tiered toxoplasmosis dosing, leucovorin rescue check, and CBC gate (Roadmap D4-395).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePyrWeightDose(input: { weightKg?: number }): Result<{ maintMg: number; loadMg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 65;
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const loadMg = 200;
  const maintMg = wt < 60 ? 50 : 75;
  const schedule = wt < 60 ? "200 mg PO x1 load, then 50 mg PO daily (< 60 kg)" : "200 mg PO x1 load, then 75 mg PO daily (>= 60 kg)";
  return finiteOk({ ok: true, maintMg, loadMg, schedule, tableData: { columns: ["Pyrimethamine Dosing", "Value"], rows: [["Weight (kg)", String(wt)], ["Loading dose", `${String(loadMg)} mg x1`], ["Maintenance", `${String(maintMg)} mg/day`], ["Schedule", schedule]] } });
}

export function computePyrLeucoCheck(input: { leucovorinMg?: number }): Result<{ leucovorinMg: number; status: string; tableData: TableData }> {
  const lv = input?.leucovorinMg ?? 15;
  if (!Number.isFinite(lv) || lv < 0 || lv > 100) return { ok: false, error: "Leucovorin dose must be finite in [0, 100] mg/day." };
  const status = lv < 10 ? "INADEQUATE (add leucovorin 10-25 mg PO daily)" : "ADEQUATE (leucovorin >= 10 mg/day rescue paired)";
  return finiteOk({ ok: true, leucovorinMg: lv, status, tableData: { columns: ["Pyrimethamine Leucovorin Check", "Value"], rows: [["Leucovorin (mg/day)", String(lv)], ["Status", status]] } });
}

export function computePyrCbcGate(input: { ancKUl?: number; pltKUl?: number }): Result<{ ancKUl: number; pltKUl: number; status: string; tableData: TableData }> {
  const anc = input?.ancKUl ?? 2.6;
  const plt = input?.pltKUl ?? 180;
  if (!Number.isFinite(anc) || anc < 0 || anc > 50) return { ok: false, error: "ANC must be finite in [0, 50] K/µL." };
  if (!Number.isFinite(plt) || plt < 0 || plt > 1500) return { ok: false, error: "Platelets must be finite in [0, 1500] K/µL." };
  const status = (anc < 1.0 || plt < 50) ? "HOLD & ESCALATE LEUCOVORIN (severe cytopenia)" : (anc < 1.5 || plt < 100) ? "INCREASE LEUCOVORIN TO 25-50 mg/day & REPEAT CBC" : "CONTINUE (weekly CBC + leucovorin rescue)";
  return finiteOk({ ok: true, ancKUl: anc, pltKUl: plt, status, tableData: { columns: ["Pyrimethamine CBC Gate", "Value"], rows: [["ANC (K/µL)", anc.toFixed(2)], ["Platelets (K/µL)", String(plt)], ["Status", status]] } });
}
