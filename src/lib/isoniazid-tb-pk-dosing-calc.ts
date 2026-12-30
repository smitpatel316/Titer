// Isoniazid 5 mg/kg / 900 mg TIW TB dosing, NAT2 peak TDM (3-6 µg/mL), and ALT/neuropathy gate (Roadmap D4-373).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeInhWeightDose(input: { weightKg?: number; schedule?: string }): Result<{ doseMg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const sched = input?.schedule ?? "daily";
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (sched !== "daily" && sched !== "tiw") return { ok: false, error: "Unknown schedule: must be 'daily' or 'tiw'." };
  // Round to a dispensable 50 mg step (100/300 mg tablets) before caps;
  // exact mg/kg gave fractional-tablet doses (e.g. 165 mg, 495 mg).
  const doseMg = sched === "daily" ? Math.min(300, Math.round((wt * 5) / 50) * 50) : Math.min(900, Math.round((wt * 15) / 50) * 50);
  return finiteOk({ ok: true, doseMg, schedule: sched, tableData: { columns: ["Isoniazid Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Schedule", sched], ["Dose (capped)", `${doseMg} mg`]] } });
}

export function computeInhPeakTdm(input: { c2hUgMl?: number }): Result<{ c2hUgMl: number; status: string; tableData: TableData }> {
  const c2 = input?.c2hUgMl ?? 4.5;
  if (!Number.isFinite(c2) || c2 < 0 || c2 > 30) return { ok: false, error: "2h peak concentration must be finite in [0, 30] µg/mL." };
  const status = c2 < 3 ? "LOW (< 3 µg/mL — rapid NAT2 acetylator / malabsorption)" : c2 <= 6 ? "TARGET (3-6 µg/mL therapeutic peak)" : "HIGH (> 6 µg/mL — slow NAT2 acetylator, monitor toxicity)";
  return finiteOk({ ok: true, c2hUgMl: c2, status, tableData: { columns: ["Isoniazid NAT2 Peak TDM", "Value"], rows: [["2h Peak (µg/mL)", c2.toFixed(2)], ["Status", status]] } });
}

export function computeInhSafetyGate(input: { altUln?: number; neuropathy?: string }): Result<{ altUln: number; neuropathy: string; status: string; tableData: TableData }> {
  const alt = input?.altUln ?? 1.0;
  const neuro = input?.neuropathy ?? "none";
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN must be finite in [0, 50]." };
  if (neuro !== "none" && neuro !== "mild" && neuro !== "severe") {
    return { ok: false, error: "Unknown neuropathy: must be 'none', 'mild', or 'severe'." };
  }
  const status = (alt >= 5 || neuro === "severe") ? "HOLD (hepatotoxicity or severe neuropathy)" : (alt >= 3 || neuro === "mild") ? "MONITOR & PYRIDOXINE (increase B6 / repeat LFTs)" : "CONTINUE (standard pyridoxine 25-50 mg/day)";
  return finiteOk({ ok: true, altUln: alt, neuropathy: neuro, status, tableData: { columns: ["Isoniazid Safety Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["Neuropathy", neuro], ["Status", status]] } });
}
