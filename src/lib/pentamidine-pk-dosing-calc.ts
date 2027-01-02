// Pentamidine IV 4 mg/kg/day PCP dosing, CrCl renal interval gate, and hypoglycemia/QTc gate (Roadmap D4-391).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePtmIvDose(input: { weightKg?: number }): Result<{ doseMg: number; capped: boolean; tableData: TableData }> {
  const wt = input?.weightKg ?? 65;
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const rawUnrounded = wt * 4;
  const capped = rawUnrounded > 300;
  const doseMg = Math.min(300, Math.round(rawUnrounded));
  return finiteOk({ ok: true, doseMg, capped, tableData: { columns: ["Pentamidine IV Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Dose (4 mg/kg, max 300 mg)", `${String(doseMg)} mg IV q24h`], ["Cap applied", capped ? "Yes (300 mg ceiling)" : "No"]] } });
}

export function computePtmRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; schedule: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 75;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const schedule = crcl < 10 ? "EXTEND TO q48h (CrCl < 10 — high nephrotoxicity)" : crcl <= 50 ? "EXTEND TO q24-36h (CrCl 10-50 — daily SCr)" : "STANDARD q24h (4 mg/kg IV over 1-2 h)";
  return finiteOk({ ok: true, crClMlMin: crcl, schedule, tableData: { columns: ["Pentamidine Renal Gate", "Value"], rows: [["CrCl (mL/min)", crcl.toFixed(1)], ["Schedule", schedule]] } });
}

export function computePtmSafetyGate(input: { glucoseMgDl?: number; qtcMs?: number }): Result<{ glucoseMgDl: number; qtcMs: number; status: string; tableData: TableData }> {
  const glu = input?.glucoseMgDl ?? 98;
  const qtc = input?.qtcMs ?? 430;
  if (!Number.isFinite(glu) || glu < 10 || glu > 600) return { ok: false, error: "Glucose must be finite in [10, 600] mg/dL." };
  if (!Number.isFinite(qtc) || qtc < 300 || qtc > 700) return { ok: false, error: "QTc must be finite in [300, 700] ms." };
  const status = (glu < 70 || qtc >= 500) ? "HOLD (hypoglycemia < 70 mg/dL or QTc >= 500 ms)" : (glu > 250 || qtc >= 470) ? "CAUTION (dysglycemia / QTc prolongation — telemetry & glucose checks)" : "CONTINUE (daily BMP, glucose, ECG, amylase/lipase)";
  return finiteOk({ ok: true, glucoseMgDl: glu, qtcMs: qtc, status, tableData: { columns: ["Pentamidine Safety Gate", "Value"], rows: [["Glucose (mg/dL)", glu.toFixed(0)], ["QTc (ms)", qtc.toFixed(0)], ["Status", status]] } });
}
