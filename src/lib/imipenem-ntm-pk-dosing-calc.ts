// Imipenem-cilastatin NTM dosing, CrCl renal adjustment gate, and CNS/seizure risk gate (Roadmap D4-385).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIpmNtmDose(input: { doseLevel?: string }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const lvl = input?.doseLevel ?? "1000mg_q12h";
  if (lvl !== "500mg_q12h" && lvl !== "1000mg_q12h") {
    return { ok: false, error: "Unknown doseLevel: must be '500mg_q12h' or '1000mg_q12h'." };
  }
  const dailyMg = lvl === "500mg_q12h" ? 1000 : 2000;
  const schedule = lvl === "500mg_q12h" ? "500 mg IV q12h (standard M. abscessus)" : "1000 mg IV q12h (severe/cavitary M. abscessus)";
  return finiteOk({ ok: true, dailyMg, schedule, tableData: { columns: ["Imipenem NTM Dosing", "Value"], rows: [["Dose level", lvl], ["Daily total", `${dailyMg} mg/day`], ["Schedule", schedule]] } });
}

export function computeIpmRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; adjustment: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 80;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const adjustment = crcl < 15 ? "AVOID / HD-ONLY (seizure risk — 250 mg q12h post-HD)" : crcl < 30 ? "REDUCE (250-500 mg q12h for CrCl 15-29)" : crcl < 60 ? "MODERATE REDUCTION (500 mg q12h max)" : "STANDARD (500-1000 mg q12h)";
  return finiteOk({ ok: true, crClMlMin: crcl, adjustment, tableData: { columns: ["Imipenem Renal Gate", "Value"], rows: [["CrCl (mL/min)", crcl.toFixed(1)], ["Adjustment", adjustment]] } });
}

export function computeIpmCnsGate(input: { riskFactor?: string }): Result<{ riskFactor: string; status: string; tableData: TableData }> {
  const rf = input?.riskFactor ?? "none";
  if (rf !== "none" && rf !== "cns_lesion" && rf !== "valproate") {
    return { ok: false, error: "Unknown riskFactor: must be 'none', 'cns_lesion', or 'valproate'." };
  }
  const status = rf === "valproate" ? "CONTRAINDICATED (carbapenem drops valproate >70%)" : rf === "cns_lesion" ? "HIGH SEIZURE RISK (cap <= 500 mg q12h or switch to cefoxitin)" : "PROCEED (monitor renal function & neuro status)";
  return finiteOk({ ok: true, riskFactor: rf, status, tableData: { columns: ["Imipenem CNS/Seizure Gate", "Value"], rows: [["Risk factor", rf], ["Status", status]] } });
}
