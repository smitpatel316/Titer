// Piperacillin-tazobactam PK/PD calculator (Roadmap D4-279).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PiptazoFtMicResult {
  keHr: number;
  halfLifeHr: number;
  ftAboveMicPct: number;
  tableData: TableData;
}

export function computePiptazoFtMic(input: {
  doseG: number;
  intervalHr: number;
  infusionHr: number;
  crclMlMin: number;
  weightKg: number;
  micMgL: number;
}): Result<PiptazoFtMicResult> {
  const { doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL } = input ?? {};
  if (
    ![doseG, intervalHr, infusionHr, crclMlMin, weightKg, micMgL].every(Number.isFinite) ||
    doseG <= 0 || intervalHr <= 0 || infusionHr <= 0 || infusionHr >= intervalHr ||
    crclMlMin <= 0 || weightKg <= 0 || micMgL <= 0
  ) {
    return { ok: false, error: "Require positive PK inputs and 0 < infusionHr < intervalHr." };
  }
  const doseMg = doseG * 1000 * (8 / 9); // piperacillin component
  const fu = 0.70;
  const clLh = 0.08 * crclMlMin + 2.5;
  const vdL = 0.22 * weightKg;
  const keHr = clLh / vdL;
  const halfLifeHr = Math.LN2 / keHr;
  const rate = doseMg / infusionHr;
  const cmaxFree = (rate / clLh) * ((1 - Math.exp(-keHr * infusionHr)) / (1 - Math.exp(-keHr * intervalHr))) * fu;
  const cminFree = cmaxFree * Math.exp(-keHr * (intervalHr - infusionHr));
  let ftAboveMicPct = 0;
  if (cminFree >= micMgL) ftAboveMicPct = 100;
  else if (cmaxFree > micMgL) {
    // sweep196: subtract the sub-MIC rise time during infusion (see cefepime).
    const aFree = fu * (rate / clLh);
    const tUp = Math.log((aFree - cminFree) / (aFree - micMgL)) / keHr;
    const tDecay = Math.log(cmaxFree / micMgL) / keHr;
    ftAboveMicPct = Math.min(100, Math.max(0, ((infusionHr - tUp + tDecay) / intervalHr) * 100));
  }

  const tableData: TableData = {
    columns: ["Pip-Tazo PK/PD Metric", "Value"],
    rows: [
      ["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`],
      ["fT > MIC (%)", `${ftAboveMicPct.toFixed(1)}% (MIC=${micMgL} mg/L)`],
    ],
  };
  return finiteOk({ ok: true, keHr, halfLifeHr, ftAboveMicPct, tableData });
}

export interface PiptazoRenalResult {
  recommendedRegimen: string;
  tableData: TableData;
}

export function computePiptazoRenalDose(input: {
  crclMlMin: number;
}): Result<PiptazoRenalResult> {
  const crcl = input?.crclMlMin;
  if (!Number.isFinite(crcl) || crcl < 0) {
    return { ok: false, error: "CrCl must be finite and >= 0 mL/min." };
  }
  const recommendedRegimen =
    crcl > 40 ? "4.5 g q8h (extended 4h) or 3.375 g q6h"
      : crcl >= 20 ? "3.375 g q8h (extended 4h) or 2.25 g q6h"
      : "2.25 g q8h (HD watch)";
  const tableData: TableData = {
    columns: ["Pip-Tazo Renal Band", "Regimen"],
    rows: [[`CrCl ${crcl.toFixed(0)} mL/min`, recommendedRegimen]],
  };
  return finiteOk({ ok: true, recommendedRegimen, tableData });
}

export interface PiptazoInfusionResult {
  rateMlHr: number;
  doseMgHr: number;
  tableData: TableData;
}

export function computePiptazoInfusionRate(input: {
  bagVolumeMl: number;
  doseG: number;
  durationHr: number;
}): Result<PiptazoInfusionResult> {
  const { bagVolumeMl, doseG, durationHr } = input ?? {};
  if (![bagVolumeMl, doseG, durationHr].every(Number.isFinite) || bagVolumeMl <= 0 || doseG <= 0 || durationHr <= 0) {
    return { ok: false, error: "Bag volume, dose, and duration must be finite and > 0." };
  }
  const rateMlHr = bagVolumeMl / durationHr;
  const doseMgHr = (doseG * 1000) / durationHr;
  const tableData: TableData = {
    columns: ["Pip-Tazo Pump Settings", "Value"],
    rows: [
      ["Infusion Rate", `${rateMlHr.toFixed(1)} mL/hr`],
      ["Drug Delivery Rate", `${doseMgHr.toFixed(0)} mg/hr`],
    ],
  };
  return finiteOk({ ok: true, rateMlHr, doseMgHr, tableData });
}
