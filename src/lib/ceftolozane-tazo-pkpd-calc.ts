// Ceftolozane-tazobactam PK/PD calculator (Roadmap D4-293).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCeftoloFtMic(input: { doseG: number; intervalHr: number; infusionHr: number; crclMlMin: number; weightKg: number; micMgL: number }): Result<{ keHr: number; halfLifeHr: number; ftAboveMicPct: number; tableData: TableData }> {
  const { doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL } = input ?? {};
  if (![doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL].every(Number.isFinite) || doseG <= 0 || intervalHr <= 0 || infusionHr <= 0 || infusionHr >= intervalHr || crclMlMin <= 0 || weightKg <= 0 || micMgL <= 0) {
    return { ok: false, error: "Require positive PK inputs and 0 < infusionHr < intervalHr." };
  }
  const ceftMg = doseG * 1000 * (2 / 3); const fu = 0.80; const clLh = 0.055 * crclMlMin + 0.5; const vdL = 0.20 * weightKg;
  const keHr = clLh / vdL; const halfLifeHr = Math.LN2 / keHr;
  const rate = ceftMg / infusionHr;
  const cmaxFree = (rate / clLh) * ((1 - Math.exp(-keHr * infusionHr)) / (1 - Math.exp(-keHr * intervalHr))) * fu;
  const cminFree = cmaxFree * Math.exp(-keHr * (intervalHr - infusionHr));
  const cssFree = (rate / clLh) * fu;
  let ftAboveMicPct = 0;
  if (cminFree >= micMgL) ftAboveMicPct = 100;
  else if (cmaxFree > micMgL) {
    const tUpHr = Math.log((cssFree - cminFree) / (cssFree - micMgL)) / keHr;
    const tDownHr = Math.log(cmaxFree / micMgL) / keHr;
    ftAboveMicPct = Math.min(100, Math.max(0, (((infusionHr - tUpHr) + tDownHr) / intervalHr) * 100));
  }
  return finiteOk({ ok: true, keHr, halfLifeHr, ftAboveMicPct, tableData: { columns: ["C/T PK/PD Metric", "Value"], rows: [["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`], ["fT > MIC (%)", `${ftAboveMicPct.toFixed(1)}%`]] } });
}
export function computeCeftoloRenalDose(input: { crclMlMin: number; indication?: "pneumonia" | "cuti" }): Result<{ recommendedRegimen: string; tableData: TableData }> {
  const c = input?.crclMlMin; const ind = input?.indication ?? "pneumonia";
  // Sweep196: an indication typo must not silently take the cUTI
  // branch (half the pneumonia dose) via the ternary else.
  if (ind !== "pneumonia" && ind !== "cuti") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  if (ind !== "pneumonia" && ind !== "cuti") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  const recommendedRegimen = ind === "pneumonia"
    ? (c > 50 ? "3 g q8h" : c >= 30 ? "1.5 g q8h" : c >= 15 ? "750 mg q8h" : "ESRD on HD: 2.25 g load then 450 mg q8h")
    : (c > 50 ? "1.5 g q8h" : c >= 30 ? "750 mg q8h" : c >= 15 ? "375 mg q8h" : "ESRD on HD: 750 mg load then 150 mg q8h");
  return finiteOk({ ok: true, recommendedRegimen, tableData: { columns: ["C/T Renal Band", "Regimen"], rows: [[`CrCl ${Number(c.toFixed(2))} (${ind})`, recommendedRegimen]] } });
}
export function computeCeftoloInfusionRate(input: { bagVolumeMl: number; durationHr: number }): Result<{ rateMlHr: number; tableData: TableData }> {
  const { bagVolumeMl, durationHr } = input ?? {};
  if (![bagVolumeMl, durationHr].every(Number.isFinite) || bagVolumeMl <= 0 || durationHr <= 0) return { ok: false, error: "Bag volume and duration must be > 0." };
  const rateMlHr = bagVolumeMl / durationHr;
  return finiteOk({ ok: true, rateMlHr, tableData: { columns: ["C/T Pump Rate", "Value"], rows: [["Infusion Rate", `${rateMlHr.toFixed(1)} mL/hr`]] } });
}
