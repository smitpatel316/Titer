// Levofloxacin 750-1000 mg MDR-TB dosing, CrCl renal interval gate, and fAUC/MIC (Roadmap D4-363).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeLevTbRegimen(input: { weightKg?: number }): Result<{ doseMg: number; label: string; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const doseMg = w >= 46 ? 1000 : w >= 30 ? 750 : 500;
  const label = `${doseMg} mg q24h (WHO MDR-TB band)`;
  return finiteOk({ ok: true, doseMg, label, tableData: { columns: ["Levofloxacin TB Regimen", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Daily dose", `${doseMg} mg`], ["Band", label]] } });
}

export function computeLevRenalGate(input: { crcl?: number }): Result<{ crcl: number; interval: string; tableData: TableData }> {
  const c = input?.crcl ?? 80;
  if (!Number.isFinite(c) || c < 1 || c > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const interval = c >= 50 ? "q24h (750-1000 mg)" : c >= 30 ? "q48h (750 mg)" : "750-1000 mg 3x/week + TDM";
  return finiteOk({ ok: true, crcl: c, interval, tableData: { columns: ["Levofloxacin Renal Gate", "Value"], rows: [["CrCl (mL/min)", c.toFixed(1)], ["Interval", interval]] } });
}

export function computeLevFaucMic(input: { fAuc24?: number; micMgL?: number }): Result<{ ratio: number; status: string; tableData: TableData }> {
  const auc = input?.fAuc24 ?? 85;
  const mic = input?.micMgL ?? 0.5;
  if (!Number.isFinite(auc) || auc <= 0 || auc > 500) return { ok: false, error: "fAUC24 must be finite in (0, 500]." };
  if (!Number.isFinite(mic) || mic <= 0 || mic > 64) return { ok: false, error: "MIC must be finite in (0, 64] mg/L." };
  const ratio = auc / mic;
  const status = ratio >= 146 ? "TARGET (>=146 fAUC/MIC TB)" : "SUBOPTIMAL (<146 fAUC/MIC)";
  return finiteOk({ ok: true, ratio, status, tableData: { columns: ["Levofloxacin fAUC/MIC", "Value"], rows: [["fAUC/MIC", ratio.toFixed(1)], ["Status", status]] } });
}
