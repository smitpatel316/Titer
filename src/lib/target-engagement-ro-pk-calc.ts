// Target Engagement Receptor Occupancy (RO) & Biomarker PK/PD (Roadmap D4-147).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FreeDrugRoResult {
  roPct: number;
  tableData: TableData;
}

export function computeFreeDrugRo(input: { freeConcNm: number; kdNm: number; hillN?: number }): Result<FreeDrugRoResult> {
  const { freeConcNm, kdNm } = input ?? {};
  const hill = input?.hillN ?? 1;
  if ([freeConcNm, kdNm, hill].some((v) => !Number.isFinite(v)) || freeConcNm < 0 || kdNm <= 0 || hill <= 0) {
    return { ok: false, error: "Require [D]_u >= 0, Kd > 0, and Hill n > 0." };
  }
  // Log-space logistic: Math.pow(conc, hill) overflows to Inf/Inf=NaN
  // for large Hill coefficients.
  const roPct = freeConcNm === 0 ? 0 : 100 / (1 + Math.exp(-hill * Math.log(freeConcNm / kdNm)));
  const tableData: TableData = {
    columns: ["Receptor Occupancy", "Value"],
    rows: [
      ["Free conc / Kd ratio", `${(freeConcNm / kdNm).toFixed(2)}×`],
      ["Target Engagement (RO%)", `${roPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, roPct, tableData };
}

export interface CavgToRoResult {
  cuTargetNm: number;
  ctotalTargetNm: number;
  tableData: TableData;
}

export function computeCavgToRoTarget(input: { targetRoPct: number; kdNm: number; fuPlasma?: number }): Result<CavgToRoResult> {
  const { targetRoPct, kdNm } = input ?? {};
  const fu = input?.fuPlasma ?? 1;
  if (!Number.isFinite(targetRoPct) || targetRoPct <= 0 || targetRoPct >= 100 || !Number.isFinite(kdNm) || kdNm <= 0 || !Number.isFinite(fu) || fu <= 0 || fu > 1) {
    return { ok: false, error: "Require target RO in (0, 100)%, Kd > 0, and f_u in (0, 1]." };
  }
  const frac = targetRoPct / 100;
  const cuTargetNm = (kdNm * frac) / (1 - frac);
  const ctotalTargetNm = cuTargetNm / fu;
  const tableData: TableData = {
    columns: ["Target Exposure for RO", "Value"],
    rows: [
      ["Required free C_u", `${cuTargetNm.toFixed(2)} nM`],
      ["Required total C_avg", `${ctotalTargetNm.toFixed(2)} nM`],
    ],
  };
  return { ok: true, cuTargetNm, ctotalTargetNm, tableData };
}

export interface BiomarkerImaxResult {
  inhibitionPct: number;
  remainingPct: number;
  tableData: TableData;
}

export function computeBiomarkerImaxShift(input: { concNm: number; ic50Nm: number; iMaxPct?: number; hillN?: number }): Result<BiomarkerImaxResult> {
  const { concNm, ic50Nm } = input ?? {};
  const iMax = input?.iMaxPct ?? 95;
  const hill = input?.hillN ?? 1;
  if ([concNm, ic50Nm, iMax, hill].some((v) => !Number.isFinite(v)) || concNm < 0 || ic50Nm <= 0 || iMax <= 0 || iMax > 100 || hill <= 0) {
    return { ok: false, error: "Require conc >= 0, IC50 > 0, Imax in (0, 100]%, and Hill n > 0." };
  }
  const inhibitionPct = concNm === 0 ? 0 : iMax / (1 + Math.exp(-hill * Math.log(concNm / ic50Nm)));
  const remainingPct = 100 - inhibitionPct;
  const tableData: TableData = {
    columns: ["Biomarker Suppression", "Value"],
    rows: [
      ["Inhibition vs baseline", `${inhibitionPct.toFixed(1)}%`],
      ["Residual biomarker activity", `${remainingPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, inhibitionPct, remainingPct, tableData };
}