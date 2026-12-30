// Kanamycin 15 mg/kg MDR-TB IM/IV dosing, CrCl interval adjustment, and peak TDM (Roadmap D4-357).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeKanWeightDose(input: { weightKg?: number }): Result<{ doseMg: number; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const doseMg = Math.min(1000, w * 15);
  return finiteOk({ ok: true, doseMg, tableData: { columns: ["Kanamycin TB Dosing", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Target dose (15 mg/kg)", `${doseMg.toFixed(0)} mg (max 1000)`]] } });
}

export function computeKanRenalGate(input: { crcl?: number }): Result<{ crcl: number; interval: string; tableData: TableData }> {
  const c = input?.crcl ?? 80;
  if (!Number.isFinite(c) || c < 1 || c > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const interval = c >= 50 ? "DAILY (15 mg/kg q24h)" : c >= 30 ? "EXTENDED (15 mg/kg q48h)" : "2-3x/WEEK + TDM/Nephrology";
  return finiteOk({ ok: true, crcl: c, interval, tableData: { columns: ["Kanamycin Renal Gate", "Value"], rows: [["CrCl (mL/min)", c.toFixed(1)], ["Interval", interval]] } });
}

export function computeKanPeakTdm(input: { peakUgMl?: number }): Result<{ peakUgMl: number; status: string; tableData: TableData }> {
  const p = input?.peakUgMl ?? 40;
  if (!Number.isFinite(p) || p <= 0 || p > 150) return { ok: false, error: "Peak concentration must be finite in (0, 150] µg/mL." };
  const status = p < 35 ? "LOW (<35 µg/mL)" : p <= 45 ? "TARGET (35-45 µg/mL)" : "HIGH (>45 µg/mL; ototoxicity/renal risk)";
  return finiteOk({ ok: true, peakUgMl: p, status, tableData: { columns: ["Kanamycin Peak TDM", "Value"], rows: [["Peak (µg/mL)", p.toFixed(1)], ["Status", status]] } });
}
