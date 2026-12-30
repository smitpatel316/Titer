// Aztreonam renal PK/PD calculator (Roadmap D4-289).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAztreonamFtMic(input: { doseG: number; intervalHr: number; infusionHr: number; crclMlMin: number; weightKg: number; micMgL: number }): Result<{ keHr: number; halfLifeHr: number; ftAboveMicPct: number; tableData: TableData }> {
  const { doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL } = input ?? {};
  if (![doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL].every(Number.isFinite) || doseG <= 0 || intervalHr <= 0 || infusionHr <= 0 || infusionHr >= intervalHr || crclMlMin <= 0 || weightKg <= 0 || micMgL <= 0) {
    return { ok: false, error: "Require positive PK inputs and 0 < infusionHr < intervalHr." };
  }
  const fu = 0.44;
  const clLh = 0.055 * crclMlMin + 0.8;
  const vdL = 0.20 * weightKg;
  const keHr = clLh / vdL;
  const halfLifeHr = Math.LN2 / keHr;
  const rate = (doseG * 1000) / infusionHr;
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
  const tableData: TableData = { columns: ["Aztreonam PK/PD Metric", "Value"], rows: [["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`], ["fT > MIC (%)", `${ftAboveMicPct.toFixed(1)}%`]] };
  return finiteOk({ ok: true, keHr, halfLifeHr, ftAboveMicPct, tableData });
}

export function computeAztreonamRenalDose(input: { crclMlMin: number }): Result<{ recommendedRegimen: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0 mL/min." };
  const recommendedRegimen = c > 30 ? "2 g q8h (load 2 g)" : c >= 10 ? "1 g q8h (50% maint)" : "500 mg q8h (25% maint)";
  const tableData: TableData = { columns: ["Aztreonam Renal Band", "Regimen"], rows: [[`CrCl ${Number(c.toFixed(2))} mL/min`, recommendedRegimen]] };
  return finiteOk({ ok: true, recommendedRegimen, tableData });
}

export function computeAztreonamInfusionMix(input: { bagVolumeMl: number; durationHr: number; doseG: number }): Result<{ rateMlHr: number; reconMl: number; tableData: TableData }> {
  const { bagVolumeMl, durationHr, doseG } = input ?? {};
  if (![bagVolumeMl, durationHr, doseG].every(Number.isFinite) || bagVolumeMl <= 0 || durationHr <= 0 || doseG <= 0) return { ok: false, error: "Bag volume, duration, and dose must be > 0." };
  const rateMlHr = bagVolumeMl / durationHr;
  const reconMl = doseG * 3; // 3 mL SWFI per gram standard reconstitution
  const tableData: TableData = { columns: ["Aztreonam Prep & Pump", "Value"], rows: [["Reconstitution SWFI", `${reconMl.toFixed(1)} mL`], ["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`]] };
  return finiteOk({ ok: true, rateMlHr, reconMl, tableData });
}
