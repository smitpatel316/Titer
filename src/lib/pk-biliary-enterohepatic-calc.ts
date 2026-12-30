// Biliary clearance & enterohepatic recirculation (EHR) PK metrics (Roadmap D4-219).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface EhrAucResult {
  ehrFraction: number;
  aucInflationFactor: number;
  effectiveAucRatioPct: number;
  tableData: TableData;
}

export function computeEhrFractionAuc(input: {
  fractionBiliary: number;
  fractionReabsorbed: number;
}): Result<EhrAucResult> {
  const { fractionBiliary, fractionReabsorbed } = input ?? {};
  if (!Number.isFinite(fractionBiliary) || !Number.isFinite(fractionReabsorbed) ||
      fractionBiliary < 0 || fractionBiliary > 1 || fractionReabsorbed < 0 || fractionReabsorbed > 1) {
    return { ok: false, error: "Biliary and reabsorption fractions must lie in [0, 1]." };
  }
  const ehrFraction = fractionBiliary * fractionReabsorbed;
  if (ehrFraction >= 0.999) {
    return { ok: false, error: "Product f_b * f_r must be < 0.999 for finite steady-state AUC." };
  }
  const aucInflationFactor = 1 / (1 - ehrFraction);
  const effectiveAucRatioPct = (aucInflationFactor - 1) * 100;

  const tableData: TableData = {
    columns: ["EHR AUC Inflation", "Value"],
    rows: [
      ["Effective EHR Fraction (f_b · f_r)", ehrFraction.toFixed(4)],
      ["AUC Inflation Factor 1/(1−f_b·f_r)", `${aucInflationFactor.toFixed(3)}×`],
      ["AUC Increase from EHR (%)", `+${effectiveAucRatioPct.toFixed(1)}%`],
    ],
  };

  return { ok: true, ehrFraction, aucInflationFactor, effectiveAucRatioPct, tableData };
}

export interface BiliaryClResult {
  clBileMlMinKg: number;
  fractionBiliaryPct: number;
  tableData: TableData;
}

export function computeBiliaryClearance(input: {
  amountBileUg: number;
  aucPlasmaUgMinMl: number;
  clTotalMlMinKg: number;
}): Result<BiliaryClResult> {
  const { amountBileUg, aucPlasmaUgMinMl, clTotalMlMinKg } = input ?? {};
  if ([amountBileUg, aucPlasmaUgMinMl, clTotalMlMinKg].some((v) => !Number.isFinite(v)) ||
      amountBileUg < 0 || aucPlasmaUgMinMl <= 0 || clTotalMlMinKg <= 0) {
    return { ok: false, error: "Require amount >= 0, AUC > 0, and CL_total > 0." };
  }
  const clBileMlMinKg = amountBileUg / aucPlasmaUgMinMl;
  const fractionBiliaryPct = (clBileMlMinKg / clTotalMlMinKg) * 100;

  const tableData: TableData = {
    columns: ["Biliary Clearance CL_bile", "Value"],
    rows: [
      ["CL_bile (A_bile / AUC)", `${clBileMlMinKg.toFixed(3)} mL/min/kg`],
      ["Biliary Fraction of CL_total", `${fractionBiliaryPct.toFixed(1)}%`],
    ],
  };

  return { ok: true, clBileMlMinKg, fractionBiliaryPct, tableData };
}

export interface SecondaryPeakResult {
  peakRatio: number;
  recircContributionPct: number;
  tableData: TableData;
}

export function computeSecondaryPeakRecirc(input: {
  cMaxPrimary: number;
  cMaxSecondary: number;
  tSecondaryHr: number;
}): Result<SecondaryPeakResult> {
  const { cMaxPrimary, cMaxSecondary, tSecondaryHr } = input ?? {};
  if ([cMaxPrimary, cMaxSecondary, tSecondaryHr].some((v) => !Number.isFinite(v)) ||
      cMaxPrimary <= 0 || cMaxSecondary < 0 || tSecondaryHr <= 0) {
    return { ok: false, error: "Require C_max1 > 0, C_max2 >= 0, and secondary peak time > 0 hr." };
  }
  const peakRatio = cMaxSecondary / cMaxPrimary;
  const recircContributionPct = (cMaxSecondary / (cMaxPrimary + cMaxSecondary)) * 100;

  const tableData: TableData = {
    columns: ["Secondary Peak Recirculation", "Value"],
    rows: [
      ["C_max2 / C_max1 Ratio", peakRatio.toFixed(3)],
      ["Secondary Peak Share (%)", `${recircContributionPct.toFixed(1)}%`],
      ["Secondary Peak Time", `${tSecondaryHr.toFixed(2)} hr`],
    ],
  };

  return { ok: true, peakRatio, recircContributionPct, tableData };
}
