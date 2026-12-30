// Ceftazidime-avibactam PK/PD calculator (Roadmap D4-285).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function computeCazaviFtMic(input: { doseG: number; intervalHr: number; infusionHr: number; crclMlMin: number; weightKg: number; micMgL: number }): Result<{ keHr: number; halfLifeHr: number; ftAboveMicPct: number; tableData: TableData }> {
  const { doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL } = input ?? {};
  if (![doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL].every(Number.isFinite) || doseG <= 0 || intervalHr <= 0 || infusionHr <= 0 || infusionHr >= intervalHr || crclMlMin <= 0 || weightKg <= 0 || micMgL <= 0) {
    return { ok: false, error: "Require positive PK inputs and 0 < infusionHr < intervalHr." };
  }
  const cazDoseMg = doseG * 1000 * 0.8;
  const fu = 0.90;
  const clLh = 0.065 * crclMlMin + 0.4;
  const vdL = 0.23 * weightKg;
  const keHr = clLh / vdL;
  const halfLifeHr = Math.LN2 / keHr;
  const rate = cazDoseMg / infusionHr;
  const cmaxFree = (rate / clLh) * ((1 - Math.exp(-keHr * infusionHr)) / (1 - Math.exp(-keHr * intervalHr))) * fu;
  const cminFree = cmaxFree * Math.exp(-keHr * (intervalHr - infusionHr));
  const cssFree = (rate / clLh) * fu;
  let ftAboveMicPct = 0;
  if (cminFree >= micMgL) ftAboveMicPct = 100;
  else if (cmaxFree > micMgL) {
    // Concentration only crosses MIC part-way through the infusion:
    // C(t)=Css-(Css-Cmin)e^{-ke t}; counting the whole infusion
    // overstates fT>MIC when MIC is close to Cmax.
    const tUpHr = Math.log((cssFree - cminFree) / (cssFree - micMgL)) / keHr;
    const tDownHr = Math.log(cmaxFree / micMgL) / keHr;
    ftAboveMicPct = Math.min(100, Math.max(0, (((infusionHr - tUpHr) + tDownHr) / intervalHr) * 100));
  }
  const tableData: TableData = {
    columns: ["CAZ-AVI PK/PD Metric", "Value"],
    rows: [["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`], ["fT > MIC (%)", `${ftAboveMicPct.toFixed(1)}%`]],
  };
  return finiteOk({ ok: true, keHr, halfLifeHr, ftAboveMicPct, tableData });
}

export function computeCazaviRenalDose(input: { crclMlMin: number }): Result<{ recommendedRegimen: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0 mL/min." };
  const recommendedRegimen = c > 50 ? "2.5 g q8h" : c > 30 ? "1.25 g q8h" : c > 15 ? "0.94 g q12h" : c > 5 ? "0.94 g q24h" : "0.94 g q48h (after HD)";
  const tableData: TableData = { columns: ["CAZ-AVI Renal Band", "Regimen"], rows: [[`CrCl ${Number(c.toFixed(2))} mL/min`, recommendedRegimen]] };
  return finiteOk({ ok: true, recommendedRegimen, tableData });
}

export function computeCazaviAvibactamCt(input: { freeTroughMgL: number }): Result<{ meetsCt: boolean; tableData: TableData }> {
  const ct = input?.freeTroughMgL;
  if (!Number.isFinite(ct) || ct < 0) return { ok: false, error: "Avibactam trough must be finite and >= 0 mg/L." };
  const meetsCt = ct >= 1.0;
  const tableData: TableData = { columns: ["Avibactam Free Trough", "Value"], rows: [["fCmin", `${ct.toFixed(2)} mg/L`], ["Target (>=1.0 mg/L)", meetsCt ? "Met" : "Below target"]] };
  return finiteOk({ ok: true, meetsCt, tableData });
}
