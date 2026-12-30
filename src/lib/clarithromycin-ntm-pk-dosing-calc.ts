// Clarithromycin NTM daily/TIW dosing, CrCl <30 renal reduction gate, and QTc/CYP3A4 DDI gate (Roadmap D4-381).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeClrNtmDose(input: { regimen?: string; weightKg?: number }): Result<{ doseMg: number; schedule: string; tableData: TableData }> {
  const reg = input?.regimen ?? "daily";
  const wt = input?.weightKg ?? 65;
  if (reg !== "daily" && reg !== "tiw") return { ok: false, error: "Unknown regimen: must be 'daily' or 'tiw'." };
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const doseMg = reg === "tiw" ? 1000 : wt < 50 ? 500 : 1000;
  const schedule = reg === "tiw" ? "1000 mg TIW (nodular/bronchiectatic MAC)" : wt < 50 ? "500 mg daily (250 mg BID for <50 kg)" : "1000 mg daily (500 mg BID)";
  return finiteOk({ ok: true, doseMg, schedule, tableData: { columns: ["Clarithromycin NTM Dosing", "Value"], rows: [["Regimen", reg], ["Weight (kg)", wt.toFixed(1)], ["Total daily/TIW dose", `${doseMg} mg`], ["Schedule", schedule]] } });
}

export function computeClrRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; adjustment: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 65;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const adjustment = crcl < 30 ? "REDUCE 50% (max 500 mg/day for CrCl < 30)" : "STANDARD (no renal reduction)";
  return finiteOk({ ok: true, crClMlMin: crcl, adjustment, tableData: { columns: ["Clarithromycin Renal Gate", "Value"], rows: [["CrCl (mL/min)", crcl.toFixed(1)], ["Adjustment", adjustment]] } });
}

export function computeClrQtcGate(input: { qtcMs?: number; cypRisk?: string }): Result<{ qtcMs: number; cypRisk: string; status: string; tableData: TableData }> {
  const qtc = input?.qtcMs ?? 430;
  const cyp = input?.cypRisk ?? "none";
  if (!Number.isFinite(qtc) || qtc < 300 || qtc > 700) return { ok: false, error: "QTc must be finite in [300, 700] ms." };
  if (cyp !== "none" && cyp !== "statin_ccb" && cyp !== "rifampin") {
    return { ok: false, error: "Unknown cypRisk: must be 'none', 'statin_ccb', or 'rifampin'." };
  }
  const status = qtc >= 500 ? "HOLD (QTc >= 500 ms — torsades risk)" : cyp === "rifampin" ? "SUBOPTIMAL (rifampin lowers clarithromycin AUC — prefer azithromycin)" : (qtc >= 470 || cyp === "statin_ccb") ? "CAUTION (ECG monitoring & CYP3A4 adjustment)" : "PROCEED (baseline ECG & DDI check)";
  return finiteOk({ ok: true, qtcMs: qtc, cypRisk: cyp, status, tableData: { columns: ["Clarithromycin QTc/CYP Gate", "Value"], rows: [["QTc (ms)", qtc.toFixed(0)], ["CYP3A4 co-med", cyp], ["Status", status]] } });
}
