// Ethambutol 15-25 mg/kg TB dosing, CrCl <30 TIW renal gate, and optic acuity gate (Roadmap D4-371).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeEmbWeightDose(input: { weightKg?: number; mgPerKg?: number }): Result<{ rawMg: number; roundedMg: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const target = input?.mgPerKg ?? 20;
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (!Number.isFinite(target) || target < 15 || target > 25) return { ok: false, error: "Target dose must be finite in [15, 25] mg/kg." };
  const rawMg = wt * target;
  // Cap at the 1600 mg maximum used by the EMB weight-band engine
  // (ethambutol-pyrazinamide-pk-calc: >75 kg band = 1600 mg); the
  // uncapped product reached 5000 mg at 200 kg x 25 mg/kg.
  const roundedMg = Math.min(1600, Math.round(rawMg / 100) * 100);
  return finiteOk({ ok: true, rawMg, roundedMg, tableData: { columns: ["Ethambutol Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Target (mg/kg)", target.toFixed(1)], ["Calculated (mg)", rawMg.toFixed(0)], ["Tablet-rounded (100 mg step, max 1600 mg)", `${roundedMg} mg`]] } });
}

export function computeEmbRenalGate(input: { crClMlMin?: number }): Result<{ crClMlMin: number; schedule: string; tableData: TableData }> {
  const crcl = input?.crClMlMin ?? 65;
  if (!Number.isFinite(crcl) || crcl < 1 || crcl > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const schedule = crcl < 30 ? "TIW (20-25 mg/kg 3x/week for CrCl < 30)" : "DAILY (15-25 mg/kg once daily)";
  return finiteOk({ ok: true, crClMlMin: crcl, schedule, tableData: { columns: ["Ethambutol Renal Gate", "Value"], rows: [["CrCl (mL/min)", crcl.toFixed(1)], ["Schedule", schedule]] } });
}

export function computeEmbOpticGate(input: { visionChange?: string }): Result<{ visionChange: string; status: string; tableData: TableData }> {
  const vc = input?.visionChange ?? "none";
  if (vc !== "none" && vc !== "mild" && vc !== "loss") {
    return { ok: false, error: "Unknown visionChange: must be 'none', 'mild', or 'loss'." };
  }
  const status = vc === "loss" ? "DISCONTINUE IMMEDIATELY (optic neuritis)" : vc === "mild" ? "HOLD & OPHTHALMOLOGY EVAL (color/acuity shift)" : "CONTINUE (monthly Ishihara & visual acuity)";
  return finiteOk({ ok: true, visionChange: vc, status, tableData: { columns: ["Ethambutol Optic Gate", "Value"], rows: [["Vision change", vc], ["Status", status]] } });
}
