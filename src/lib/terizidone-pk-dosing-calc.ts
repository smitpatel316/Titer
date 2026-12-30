// Terizidone 10-15 mg/kg MDR-TB dosing, CrCl renal gate, and peak TDM (Roadmap D4-353).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTrzWeightDose(input: { weightKg?: number; mgPerKg?: number }): Result<{ dailyMg: number; caps250: number; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  const dose = input?.mgPerKg ?? 12.5;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (!Number.isFinite(dose) || dose < 10 || dose > 15) return { ok: false, error: "Target dose must be in [10, 15] mg/kg/day." };
  const dailyMg = Math.min(1000, w * dose);
  const caps250 = Math.max(1, Math.round(dailyMg / 250));
  return finiteOk({ ok: true, dailyMg, caps250, tableData: { columns: ["Terizidone Dosing", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Target daily dose", `${dailyMg.toFixed(0)} mg/day (max 1000)`], ["250 mg capsules", `${caps250} caps/day`]] } });
}

export function computeTrzRenalGate(input: { crcl?: number }): Result<{ crcl: number; guidance: string; tableData: TableData }> {
  const c = input?.crcl ?? 80;
  if (!Number.isFinite(c) || c < 1 || c > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const guidance = c >= 50 ? "STANDARD (10-15 mg/kg/day)" : c >= 30 ? "REDUCE (max 500 mg/day; TDM)" : "AVOID OR 250 mg q48h + TDM";
  return finiteOk({ ok: true, crcl: c, guidance, tableData: { columns: ["Terizidone Renal Gate", "Value"], rows: [["CrCl (mL/min)", c.toFixed(1)], ["Guidance", guidance]] } });
}

export function computeTrzPeakTdm(input: { peakUgMl?: number }): Result<{ peakUgMl: number; status: string; tableData: TableData }> {
  const p = input?.peakUgMl ?? 27;
  if (!Number.isFinite(p) || p <= 0 || p > 150) return { ok: false, error: "Peak concentration must be finite in (0, 150] µg/mL." };
  const status = p < 20 ? "LOW (<20 µg/mL cycloserine-eq)" : p <= 35 ? "TARGET (20-35 µg/mL)" : "HIGH (>35 µg/mL; neurotoxicity risk)";
  return finiteOk({ ok: true, peakUgMl: p, status, tableData: { columns: ["Terizidone Peak TDM", "Value"], rows: [["Peak (µg/mL)", p.toFixed(1)], ["Status", status]] } });
}
