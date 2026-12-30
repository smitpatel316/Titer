// Moxifloxacin 400-800 mg MDR-TB dosing, fAUC/MIC ratio, and QTcF hold gate (Roadmap D4-361).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMoxTbRegimen(input: { doseMg?: number }): Result<{ doseMg: number; label: string; tableData: TableData }> {
  const d = input?.doseMg ?? 400;
  if (!Number.isFinite(d) || ![400, 600, 800].includes(d)) {
    return { ok: false, error: "Dose must be 400, 600, or 800 mg daily." };
  }
  const label = d === 400 ? "STANDARD (400 mg q24h)" : `HIGH-DOSE (${d} mg q24h; ECG/PK)`;
  return finiteOk({ ok: true, doseMg: d, label, tableData: { columns: ["Moxifloxacin TB Regimen", "Value"], rows: [["Daily dose", `${d} mg`], ["Regimen", label]] } });
}

export function computeMoxFaucMic(input: { fAuc24?: number; micMgL?: number }): Result<{ ratio: number; status: string; tableData: TableData }> {
  const auc = input?.fAuc24 ?? 35;
  const mic = input?.micMgL ?? 0.5;
  if (!Number.isFinite(auc) || auc <= 0 || auc > 500) return { ok: false, error: "fAUC24 must be finite in (0, 500]." };
  if (!Number.isFinite(mic) || mic <= 0 || mic > 64) return { ok: false, error: "MIC must be finite in (0, 64] mg/L." };
  const ratio = auc / mic;
  const status = ratio >= 53 ? "TARGET (>=53 fAUC/MIC TB)" : "SUBOPTIMAL (<53 fAUC/MIC)";
  return finiteOk({ ok: true, ratio, status, tableData: { columns: ["Moxifloxacin fAUC/MIC", "Value"], rows: [["fAUC/MIC", ratio.toFixed(1)], ["Status", status]] } });
}

export function computeMoxQtcfGate(input: { qtcfMs?: number }): Result<{ qtcfMs: number; status: string; tableData: TableData }> {
  const q = input?.qtcfMs ?? 430;
  if (!Number.isFinite(q) || q < 250 || q > 800) return { ok: false, error: "QTcF must be finite in [250, 800] ms." };
  const status = q >= 500 ? "HOLD (QTcF >=500 ms)" : q >= 470 ? "MONITOR (QTcF 470-499 ms)" : "CONTINUE (QTcF <470 ms)";
  return finiteOk({ ok: true, qtcfMs: q, status, tableData: { columns: ["Moxifloxacin QTcF Gate", "Value"], rows: [["QTcF (ms)", q.toFixed(0)], ["Status", status]] } });
}
