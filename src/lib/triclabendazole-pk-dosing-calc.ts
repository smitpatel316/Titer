// Triclabendazole fascioliasis weight-based dosing, QTc prolongation gate, and biliary/hepatic gate (Roadmap D4-419).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTcbWtDose(input: { weightKg?: number }): Result<{ perDoseMg: number; totalCourseMg: number; roundedPerDoseMg: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 62.5;
  if (!Number.isFinite(wt) || wt < 12 || wt > 200) return { ok: false, error: "Weight must be finite in [12, 200] kg (FDA labeled >= 6 yr)." };
  const perDoseMg = wt * 10;
  const roundedPerDoseMg = Math.max(125, Math.round(perDoseMg / 125) * 125);
  const totalCourseMg = roundedPerDoseMg * 2;
  return finiteOk({ ok: true, perDoseMg, totalCourseMg, roundedPerDoseMg, tableData: { columns: ["Triclabendazole Dosing", "Value"], rows: [["Weight (kg)", String(wt)], ["Exact 10 mg/kg per dose", `${perDoseMg.toFixed(1)} mg`], ["Rounded to 125 mg (half 250 mg tab)", `${String(roundedPerDoseMg)} mg PO q12h x 2 doses with food`], ["Total course (2 doses)", `${String(totalCourseMg)} mg`]] } });
}

export function computeTcbQtcGate(input: { qtcMs?: number }): Result<{ qtcMs: number; status: string; tableData: TableData }> {
  const qtc = input?.qtcMs ?? 420;
  if (!Number.isFinite(qtc) || qtc < 300 || qtc > 700) return { ok: false, error: "QTc must be finite in [300, 700] ms." };
  const status = qtc >= 500 ? "AVOID / SPECIALIST TELEMETRY (QTc >= 500 ms — FDA QT prolongation warning)" : qtc >= 470 ? "MONITOR ECG & ELECTROLYTES CLOSELY (QTc 470-499 ms)" : "PROCEED (QTc < 470 ms; check CYP2C19 substrate DDIs)";
  return finiteOk({ ok: true, qtcMs: qtc, status, tableData: { columns: ["Triclabendazole QTc Gate", "Value"], rows: [["Baseline QTc (ms)", String(qtc)], ["Status", status]] } });
}

export function computeTcbBiliaryGate(input: { altUlnRatio?: number }): Result<{ altUlnRatio: number; status: string; tableData: TableData }> {
  const alt = input?.altUlnRatio ?? 1.4;
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN ratio must be finite in [0, 50]." };
  const status = alt >= 5 ? "EVALUATE BILIARY OBSTRUCTION / CHOLANGITIS (ultrasound before or during fluke clearance)" : alt >= 3 ? "MONITOR LFTs & RUQ COLIC SYMPTOMS" : "STANDARD POST-DOSE FOLLOW-UP (counsel transient biliary colic days 3-7)";
  return finiteOk({ ok: true, altUlnRatio: alt, status, tableData: { columns: ["Triclabendazole Biliary Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["Status", status]] } });
}
