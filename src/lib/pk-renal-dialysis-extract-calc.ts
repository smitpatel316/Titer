// Hemodialysis Drug Extraction Clearance, Fraction Removed & Supplemental Dose (Roadmap D4-211).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DialysisExtractResult {
  extractionRatio: number;
  clHdMlMin: number;
  tableData: TableData;
}

export function computeDialysisExtractionCl(input: {
  bloodFlowMlMin: number;
  cArterial: number;
  cVenous: number;
}): Result<DialysisExtractResult> {
  const { bloodFlowMlMin, cArterial, cVenous } = input ?? {};
  if ([bloodFlowMlMin, cArterial, cVenous].some((v) => !Number.isFinite(v)) ||
      bloodFlowMlMin <= 0 || cArterial <= 0 || cVenous < 0 || cVenous > cArterial) {
    return { ok: false, error: "Require flow > 0, C_art > 0, and 0 <= C_ven <= C_art." };
  }
  const extractionRatio = (cArterial - cVenous) / cArterial;
  const clHdMlMin = bloodFlowMlMin * extractionRatio;
  if (!Number.isFinite(clHdMlMin)) return { ok: false, error: "Dialysis clearance overflowed to a non-finite value; rescale the inputs." };
  const tableData: TableData = {
    columns: ["Dialyzer Extraction", "Value"],
    rows: [
      ["Extraction ratio E", extractionRatio.toFixed(3)],
      ["Dialysis clearance CL_HD", `${clHdMlMin.toFixed(1)} mL/min (${(clHdMlMin * 0.06).toFixed(2)} L/h)`],
    ],
  };
  return finiteOk({ ok: true, extractionRatio, clHdMlMin, tableData });
}

export interface FractionRemovedResult {
  fractionRemovedPct: number;
  tableData: TableData;
}

export function computeFractionRemovedHd(input: {
  clHdLh: number;
  clNonDialysisLh: number;
  durationH: number;
  vdL: number;
}): Result<FractionRemovedResult> {
  const { clHdLh, clNonDialysisLh, durationH, vdL } = input ?? {};
  if ([clHdLh, clNonDialysisLh, durationH, vdL].some((v) => !Number.isFinite(v)) ||
      clHdLh < 0 || clNonDialysisLh < 0 || durationH <= 0 || vdL <= 0 || clHdLh + clNonDialysisLh <= 0) {
    return { ok: false, error: "Require duration/Vd > 0 and total clearance > 0." };
  }
  const clTot = clHdLh + clNonDialysisLh;
  const frac = (clHdLh / clTot) * (1 - Math.exp(-(clTot / vdL) * durationH));
  const fractionRemovedPct = frac * 100;
  if (!Number.isFinite(clTot) || !Number.isFinite(fractionRemovedPct)) {
    return { ok: false, error: "Fraction removed overflowed to a non-finite value; rescale the clearances." };
  }
  const tableData: TableData = {
    columns: ["Hemodialysis Removal", "Value"],
    rows: [
      ["Total clearance during HD", `${clTot.toFixed(2)} L/h`],
      ["Fraction removed by HD", `${fractionRemovedPct.toFixed(1)}%`],
    ],
  };
  return finiteOk({ ok: true, fractionRemovedPct, tableData });
}

export interface PostHdSupplementResult {
  supplementDoseMg: number;
  tableData: TableData;
}

export function computePostHdSupplement(input: {
  maintDoseMg: number;
  fractionRemovedPct: number;
}): Result<PostHdSupplementResult> {
  const { maintDoseMg, fractionRemovedPct } = input ?? {};
  if (!Number.isFinite(maintDoseMg) || maintDoseMg <= 0 || !Number.isFinite(fractionRemovedPct) ||
      fractionRemovedPct < 0 || fractionRemovedPct > 100) {
    return { ok: false, error: "Require maintenance dose > 0 and removal % in [0, 100]." };
  }
  const supplementDoseMg = maintDoseMg * (fractionRemovedPct / 100);
  const tableData: TableData = {
    columns: ["Post-HD Supplement", "Value"],
    rows: [
      ["Fraction removed", `${fractionRemovedPct.toFixed(1)}%`],
      ["Supplemental dose post-HD", `${supplementDoseMg.toFixed(1)} mg`],
    ],
  };
  return finiteOk({ ok: true, supplementDoseMg, tableData });
}
