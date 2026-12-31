// Pyrazinamide 25 mg/kg TB dosing, CrCl TIW adjustment, and ALT/uric acid gate (Roadmap D4-365).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePyzWeightDose(input: { weightKg?: number }): Result<{ doseMg: number; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  // Round to a dispensable 250 mg step (500 mg tablets, halved) under
  // the 2000 mg cap; exact mg/kg gave e.g. 1525 mg at 61 kg.
  const doseMg = Math.min(2000, Math.round((w * 25) / 250) * 250);
  return finiteOk({ ok: true, doseMg, tableData: { columns: ["Pyrazinamide TB Dosing", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Target daily dose", `${doseMg.toFixed(0)} mg (max 2000)`]] } });
}

export function computePyzRenalGate(input: { crcl?: number }): Result<{ crcl: number; schedule: string; tableData: TableData }> {
  const c = input?.crcl ?? 80;
  if (!Number.isFinite(c) || c < 1 || c > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const schedule = c >= 30 ? "DAILY (25 mg/kg q24h)" : "3x/WEEK (25-35 mg/kg TIW)";
  return finiteOk({ ok: true, crcl: c, schedule, tableData: { columns: ["Pyrazinamide Renal Gate", "Value"], rows: [["CrCl (mL/min)", c.toFixed(1)], ["Schedule", schedule]] } });
}

export function computePyzAltUricGate(input: { altUln?: number; uricMgDl?: number }): Result<{ altUln: number; uricMgDl: number; status: string; tableData: TableData }> {
  const alt = input?.altUln ?? 1.2;
  const ua = input?.uricMgDl ?? 6.5;
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN must be finite in [0, 50]." };
  if (!Number.isFinite(ua) || ua < 0 || ua > 30) return { ok: false, error: "Uric acid must be finite in [0, 30] mg/dL." };
  const status = alt >= 5 ? "HOLD (ALT >=5x ULN hepatotoxicity)" : (alt >= 3 || ua >= 10) ? "MONITOR (LFT or hyperuricemia)" : "CONTINUE (routine LFT/uric acid)";
  return finiteOk({ ok: true, altUln: alt, uricMgDl: ua, status, tableData: { columns: ["Pyrazinamide Safety Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["Uric Acid (mg/dL)", ua.toFixed(1)], ["Status", status]] } });
}
