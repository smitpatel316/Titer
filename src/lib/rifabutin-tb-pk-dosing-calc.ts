// Rifabutin CYP3A4-adjusted dosing, ANC/platelet check, and peak TDM (Roadmap D4-367).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRbtCypDose(input: { cypMode?: string }): Result<{ doseMg: number; guidance: string; tableData: TableData }> {
  const mode = input?.cypMode ?? "none";
  if (!["none", "inhibitor", "inducer"].includes(mode)) {
    return { ok: false, error: "cypMode must be none, inhibitor, or inducer." };
  }
  const doseMg = mode === "inhibitor" ? 150 : mode === "inducer" ? 450 : 300;
  const guidance = mode === "inhibitor" ? "REDUCE (150 mg daily w/ CYP3A4 inhibitor)" : mode === "inducer" ? "INCREASE (450 mg daily w/ CYP3A4 inducer)" : "STANDARD (300 mg daily)";
  return finiteOk({ ok: true, doseMg, guidance, tableData: { columns: ["Rifabutin CYP3A4 Dosing", "Value"], rows: [["Interaction", mode], ["Daily dose", `${doseMg} mg`], ["Guidance", guidance]] } });
}

export function computeRbtCbcGate(input: { ancCells?: number; pltK?: number }): Result<{ ancCells: number; pltK: number; status: string; tableData: TableData }> {
  const anc = input?.ancCells ?? 3000;
  const plt = input?.pltK ?? 220;
  if (!Number.isFinite(anc) || anc < 0 || anc > 20000) return { ok: false, error: "ANC must be finite in [0, 20000] cells/µL." };
  if (!Number.isFinite(plt) || plt < 0 || plt > 1000) return { ok: false, error: "Platelets must be finite in [0, 1000] K/µL." };
  const status = (anc < 1000 || plt < 50) ? "HOLD (severe neutropenia/thrombocytopenia)" : (anc < 1500 || plt < 100) ? "MONITOR (repeat CBC)" : "CONTINUE (routine CBC)";
  return finiteOk({ ok: true, ancCells: anc, pltK: plt, status, tableData: { columns: ["Rifabutin CBC Gate", "Value"], rows: [["ANC (cells/µL)", anc.toFixed(0)], ["Platelets (K/µL)", plt.toFixed(0)], ["Status", status]] } });
}

export function computeRbtPeakTdm(input: { peakUgMl?: number }): Result<{ peakUgMl: number; status: string; tableData: TableData }> {
  const p = input?.peakUgMl ?? 0.6;
  if (!Number.isFinite(p) || p <= 0 || p > 10) return { ok: false, error: "Peak concentration must be finite in (0, 10] µg/mL." };
  const status = p < 0.45 ? "LOW (<0.45 µg/mL)" : p <= 0.9 ? "TARGET (0.45-0.9 µg/mL)" : "HIGH (>0.9 µg/mL; uveitis/cytopenia risk)";
  return finiteOk({ ok: true, peakUgMl: p, status, tableData: { columns: ["Rifabutin Peak TDM", "Value"], rows: [["Peak (µg/mL)", p.toFixed(2)], ["Status", status]] } });
}
