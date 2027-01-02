// Primaquine P. vivax radical-cure dosing, quantitative G6PD activity gate, and MetHb gate (Roadmap D4-399).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePrqIndDose(input: { regimen?: string }): Result<{ dailyBaseMg: number; schedule: string; tableData: TableData }> {
  const reg = input?.regimen ?? "vivax_high";
  if (reg !== "vivax_std" && reg !== "vivax_high") return { ok: false, error: "Regimen must be 'vivax_std' or 'vivax_high'." };
  const dailyBaseMg = reg === "vivax_high" ? 30 : 15;
  const schedule = reg === "vivax_high" ? "30 mg base (52.6 mg phosphate) PO daily x 14 days (CDC high-dose)" : "15 mg base (26.3 mg phosphate) PO daily x 14 days (WHO standard)";
  return finiteOk({ ok: true, dailyBaseMg, schedule, tableData: { columns: ["Primaquine Dosing", "Value"], rows: [["Regimen", reg], ["Daily base dose", `${String(dailyBaseMg)} mg/day`], ["Schedule", schedule]] } });
}

export function computePrqG6pdGate(input: { g6pdActivityPct?: number }): Result<{ g6pdActivityPct: number; status: string; tableData: TableData }> {
  const pct = input?.g6pdActivityPct ?? 85;
  if (!Number.isFinite(pct) || pct < 0 || pct > 200) return { ok: false, error: "G6PD activity % must be finite in [0, 200]." };
  const status = pct < 10 ? "CONTRAINDICATED (< 10% severe G6PD deficiency)" : pct < 30 ? "MODIFIED WEEKLY REGIMEN (0.75 mg/kg base weekly x 8 wks with monitoring)" : "ELIGIBLE (>= 30% activity — standard 14-day daily regimen)";
  return finiteOk({ ok: true, g6pdActivityPct: pct, status, tableData: { columns: ["Primaquine G6PD Gate", "Value"], rows: [["G6PD activity (% normal)", `${pct.toFixed(1)}%`], ["Verdict", status]] } });
}

export function computePrqMethbGate(input: { metHbPct?: number }): Result<{ metHbPct: number; status: string; tableData: TableData }> {
  const mh = input?.metHbPct ?? 2.0;
  if (!Number.isFinite(mh) || mh < 0 || mh > 80) return { ok: false, error: "Methemoglobin % must be finite in [0, 80]." };
  const status = mh >= 10 ? "HOLD PRIMAQUINE & EVALUATE (severe methemoglobinemia)" : mh >= 5 ? "MONITOR SYMPTOMS & REPEAT CO-OXIMETRY" : "CONTINUE (< 5% expected range)";
  return finiteOk({ ok: true, metHbPct: mh, status, tableData: { columns: ["Primaquine MetHb Gate", "Value"], rows: [["Methemoglobin (%)", `${mh.toFixed(1)}%`], ["Status", status]] } });
}
