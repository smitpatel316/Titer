// Cefepime beta-lactam PK/PD fT > MIC & neurotoxicity calculator (Roadmap D4-275).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CefepimeFtMicResult {
  keHr: number;
  halfLifeHr: number;
  cmaxFreeMgL: number;
  cminFreeMgL: number;
  ftAboveMicPct: number;
  tableData: TableData;
}

export function computeCefepimeFtMic(input: {
  doseMg: number;
  intervalHr: number;
  infusionHr: number;
  crclMlMin: number;
  weightKg: number;
  micMgL: number;
}): Result<CefepimeFtMicResult> {
  const { doseMg, intervalHr, infusionHr, crclMlMin, weightKg, micMgL } = input ?? {};
  if (
    ![doseMg, intervalHr, infusionHr, crclMlMin, weightKg, micMgL].every(Number.isFinite) ||
    doseMg <= 0 || intervalHr <= 0 || infusionHr <= 0 || infusionHr >= intervalHr ||
    crclMlMin <= 0 || weightKg <= 0 || micMgL <= 0
  ) {
    return { ok: false, error: "Require positive PK inputs and 0 < infusionHr < intervalHr." };
  }
  const fu = 0.80;
  // Standard linear renal scaling CL (L/h) = 0.06 * CrCl + 0.5, Vd = 0.25 * weightKg.
  const clLh = 0.06 * crclMlMin + 0.5;
  const vdL = 0.25 * weightKg;
  const keHr = clLh / vdL;
  const halfLifeHr = Math.LN2 / keHr;
  const rate = doseMg / infusionHr;
  const cmaxTotal = (rate / clLh) * ((1 - Math.exp(-keHr * infusionHr)) / (1 - Math.exp(-keHr * intervalHr)));
  const cminTotal = cmaxTotal * Math.exp(-keHr * (intervalHr - infusionHr));
  const cmaxFreeMgL = cmaxTotal * fu;
  const cminFreeMgL = cminTotal * fu;
  let ftAboveMicPct = 0;
  if (cminFreeMgL >= micMgL) {
    ftAboveMicPct = 100;
  } else if (cmaxFreeMgL > micMgL) {
    // sweep196: concentration crosses MIC partway through the infusion;
    // crediting the whole infusion overstates fT>MIC. During infusion
    // C(t) = A - (A - Cmin) e^{-ke t}, A = fu * rate / CL.
    const aFree = fu * (rate / clLh);
    const tUp = Math.log((aFree - cminFreeMgL) / (aFree - micMgL)) / keHr;
    const tDecay = Math.log(cmaxFreeMgL / micMgL) / keHr;
    ftAboveMicPct = Math.min(100, Math.max(0, ((infusionHr - tUp + tDecay) / intervalHr) * 100));
  }

  const tableData: TableData = {
    columns: ["Cefepime PK/PD Metric", "Value"],
    rows: [
      ["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`],
      ["Free Cmax / Cmin", `${cmaxFreeMgL.toFixed(1)} / ${cminFreeMgL.toFixed(1)} mg/L`],
      ["fT > MIC (%)", `${ftAboveMicPct.toFixed(1)}% (MIC=${micMgL} mg/L)`],
    ],
  };
  return finiteOk({ ok: true, keHr, halfLifeHr, cmaxFreeMgL, cminFreeMgL, ftAboveMicPct, tableData });
}

export interface CefepimeRenalResult {
  recommendedRegimen: string;
  tableData: TableData;
}

export function computeCefepimeRenalRegimen(input: {
  crclMlMin: number;
}): Result<CefepimeRenalResult> {
  const crcl = input?.crclMlMin;
  if (!Number.isFinite(crcl) || crcl < 0) {
    return { ok: false, error: "CrCl must be finite and >= 0 mL/min." };
  }
  const recommendedRegimen =
    crcl > 60 ? "2 g q8h"
      : crcl >= 30 ? "2 g q12h"
      : crcl >= 11 ? "2 g q24h"
      : "1 g q24h (HD supplement)";
  const tableData: TableData = {
    columns: ["Cefepime Renal Band", "Regimen"],
    rows: [
      [`CrCl ${crcl.toFixed(0)} mL/min`, recommendedRegimen],
    ],
  };
  return finiteOk({ ok: true, recommendedRegimen, tableData });
}

export interface CefepimeNeurotoxResult {
  riskTier: "Low Risk" | "Watch (>20 mg/L)" | "High Risk (>35 mg/L)";
  tableData: TableData;
}

export function computeCefepimeNeurotoxTrough(input: {
  troughMgL: number;
}): Result<CefepimeNeurotoxResult> {
  const trough = input?.troughMgL;
  if (!Number.isFinite(trough) || trough < 0) {
    return { ok: false, error: "Trough must be finite and >= 0 mg/L." };
  }
  const riskTier: CefepimeNeurotoxResult["riskTier"] =
    trough > 35 ? "High Risk (>35 mg/L)"
      : trough > 20 ? "Watch (>20 mg/L)"
      : "Low Risk";
  const tableData: TableData = {
    columns: ["Cefepime Neurotoxicity Check", "Value"],
    rows: [
      ["Total Trough (Cmin)", `${trough.toFixed(1)} mg/L`],
      ["Risk Tier", riskTier],
    ],
  };
  return finiteOk({ ok: true, riskTier, tableData });
}
