// Capreomycin 15 mg/kg IM/IV dosing, CrCl interval adjustment, and K+/auditory gate (Roadmap D4-355).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCapWeightDose(input: { weightKg?: number }): Result<{ doseMg: number; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const doseMg = Math.min(1000, w * 15);
  return finiteOk({ ok: true, doseMg, tableData: { columns: ["Capreomycin Dosing", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Target dose (15 mg/kg)", `${doseMg.toFixed(0)} mg (max 1000)`]] } });
}

export function computeCapRenalGate(input: { crcl?: number }): Result<{ crcl: number; interval: string; tableData: TableData }> {
  const c = input?.crcl ?? 80;
  if (!Number.isFinite(c) || c < 1 || c > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const interval = c >= 50 ? "DAILY (15 mg/kg q24h)" : c >= 30 ? "EXTENDED (15 mg/kg q48h)" : "2-3x/WEEK + TDM/Nephrology";
  return finiteOk({ ok: true, crcl: c, interval, tableData: { columns: ["Capreomycin Renal Gate", "Value"], rows: [["CrCl (mL/min)", c.toFixed(1)], ["Interval", interval]] } });
}

export function computeCapSafetyGate(input: { potassiumMeqL?: number; auditoryShiftDb?: number }): Result<{ potassiumMeqL: number; auditoryShiftDb: number; status: string; tableData: TableData }> {
  const k = input?.potassiumMeqL ?? 4.0;
  const shift = input?.auditoryShiftDb ?? 5;
  if (!Number.isFinite(k) || k < 1 || k > 9) return { ok: false, error: "Serum K+ must be finite in [1, 9] mEq/L." };
  if (!Number.isFinite(shift) || shift < 0 || shift > 100) return { ok: false, error: "Auditory shift must be finite in [0, 100] dB." };
  const status = (k < 3.0 || shift >= 20) ? "HOLD (severe hypokalemia or ototoxicity)" : (k < 3.5 || shift >= 10) ? "MONITOR (replete K+ / repeat audiogram)" : "CONTINUE (routine K+/Cr/audiogram)";
  return finiteOk({ ok: true, potassiumMeqL: k, auditoryShiftDb: shift, status, tableData: { columns: ["Capreomycin Safety Gate", "Value"], rows: [["K+ (mEq/L)", k.toFixed(2)], ["Audiogram shift (dB)", shift.toFixed(1)], ["Status", status]] } });
}
