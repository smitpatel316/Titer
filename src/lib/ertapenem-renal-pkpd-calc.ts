// Ertapenem renal & albumin-adjusted PK/PD calculator (Roadmap D4-291).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeErtapenemFtMic(input: { doseMg: number; intervalHr: number; infusionHr: number; crclMlMin: number; weightKg: number; micMgL: number }): Result<{ keHr: number; halfLifeHr: number; ftAboveMicPct: number; tableData: TableData }> {
  const { doseMg, intervalHr, infusionHr, crclMlMin, weightKg, micMgL } = input ?? {};
  if (![doseMg, intervalHr, infusionHr, crclMlMin, weightKg, micMgL].every(Number.isFinite) || doseMg <= 0 || intervalHr <= 0 || infusionHr <= 0 || infusionHr >= intervalHr || crclMlMin <= 0 || weightKg <= 0 || micMgL <= 0) {
    return { ok: false, error: "Require positive PK inputs and 0 < infusionHr < intervalHr." };
  }
  const fu = 0.08; const clLh = 0.015 * crclMlMin + 0.5; const vdL = 0.12 * weightKg;
  const keHr = clLh / vdL; const halfLifeHr = Math.LN2 / keHr;
  const rate = doseMg / infusionHr;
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
  const tableData: TableData = { columns: ["Ertapenem PK/PD Metric", "Value"], rows: [["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`], ["fT > MIC (%)", `${ftAboveMicPct.toFixed(1)}%`]] };
  return finiteOk({ ok: true, keHr, halfLifeHr, ftAboveMicPct, tableData });
}
export function computeErtapenemRenalDose(input: { crclMlMin: number }): Result<{ recommendedRegimen: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  const recommendedRegimen = c > 30 ? "1 g q24h" : "500 mg q24h";
  const tableData: TableData = { columns: ["Ertapenem Renal Band", "Regimen"], rows: [[`CrCl ${Number(c.toFixed(2))} mL/min`, recommendedRegimen]] };
  return finiteOk({ ok: true, recommendedRegimen, tableData });
}
export function computeErtapenemAlbuminFu(input: { albuminGdL: number }): Result<{ adjustedFu: number; tableData: TableData }> {
  const alb = input?.albuminGdL;
  if (!Number.isFinite(alb) || alb <= 0) return { ok: false, error: "Serum albumin must be > 0 g/dL." };
  const adjustedFu = Math.min(1, Math.max(0.01, 0.08 * (4.0 / alb)));
  const tableData: TableData = { columns: ["Ertapenem Albumin-Adj fu", "Value"], rows: [["Albumin", `${alb.toFixed(1)} g/dL`], ["Estimated fu", adjustedFu.toFixed(3)]] };
  return finiteOk({ ok: true, adjustedFu, tableData });
}
