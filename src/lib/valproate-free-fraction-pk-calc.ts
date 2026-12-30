// Valproate free fraction, albumin-adjusted effective level & loading dose (Roadmap D4-245).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ValpFreeResult {
  freeFractionPct: number;
  clinicalStatus: string;
  tableData: TableData;
}

export function computeValproateFreeFraction(input: {
  freeMcgMl: number;
  totalMcgMl: number;
}): Result<ValpFreeResult> {
  const { freeMcgMl, totalMcgMl } = input ?? {};
  if (!Number.isFinite(freeMcgMl) || !Number.isFinite(totalMcgMl) || freeMcgMl < 0 || totalMcgMl <= 0 || freeMcgMl > totalMcgMl) {
    return { ok: false, error: "Require total > 0 and 0 <= free <= total µg/mL." };
  }
  const freeFractionPct = (freeMcgMl / totalMcgMl) * 100;
  const clinicalStatus =
    freeMcgMl < 5
      ? "Subtherapeutic (<5 µg/mL)"
      : freeMcgMl <= 15
        ? "Therapeutic (5–15 µg/mL)"
        : "Supratherapeutic (>15 µg/mL)";

  const tableData: TableData = {
    columns: ["Valproate Free Fraction", "Value"],
    rows: [
      ["Free Fraction (%)", `${freeFractionPct.toFixed(2)}% (typical 5–15%)`],
      ["Free Level Status", clinicalStatus],
    ],
  };

  return finiteOk({ ok: true, freeFractionPct, clinicalStatus, tableData });
}

export interface ValpAlbResult {
  adjustedTotalMcgMl: number;
  estimatedAlphaPct: number;
  tableData: TableData;
}

export function computeValproateAlbuminAdjust(input: {
  totalMcgMl: number;
  albuminGDl: number;
}): Result<ValpAlbResult> {
  const { totalMcgMl, albuminGDl } = input ?? {};
  if (!Number.isFinite(totalMcgMl) || totalMcgMl <= 0 || !Number.isFinite(albuminGDl) || albuminGDl <= 0.4 || albuminGDl > 7) {
    // At albumin <= 0.4 the linear model puts the free fraction at
    // >=100%; it was silently capped there while the adjusted total
    // kept scaling, so the two reported numbers contradicted each other.
    return { ok: false, error: "Require total > 0 µg/mL and albumin in (0.4, 7] g/dL (linear free-fraction model breaks down below 0.4)." };
  }
  // Approximate free-fraction adjustment: alpha_u rises inversely with albumin (normal ref 4.0 g/dL)
  const adjustedTotalMcgMl = totalMcgMl * (4.0 / albuminGDl);
  const estimatedAlphaPct = 10 * (4.0 / albuminGDl);

  const tableData: TableData = {
    columns: ["Valproate Hypoalbuminemia Adj.", "Value"],
    rows: [
      ["Estimated Free Fraction (vs Alb 4.0)", `${estimatedAlphaPct.toFixed(1)}%`],
      ["Normalized Equivalent Total", `${adjustedTotalMcgMl.toFixed(1)} µg/mL`],
    ],
  };

  return finiteOk({ ok: true, adjustedTotalMcgMl, estimatedAlphaPct, tableData });
}

export interface ValpLoadResult {
  vdL: number;
  loadingDoseMg: number;
  tableData: TableData;
}

export function computeValproateLoadingDose(input: {
  weightKg: number;
  targetMcgMl?: number;
  currentMcgMl?: number;
}): Result<ValpLoadResult> {
  const weightKg = input?.weightKg;
  const targetMcgMl = input?.targetMcgMl ?? 80;
  const currentMcgMl = input?.currentMcgMl ?? 0;
  if (
    !Number.isFinite(weightKg) || weightKg <= 0 ||
    !Number.isFinite(targetMcgMl) || targetMcgMl <= 0 || targetMcgMl > 200 ||
    !Number.isFinite(currentMcgMl) || currentMcgMl < 0 || currentMcgMl >= targetMcgMl
  ) {
    return { ok: false, error: "Require weight > 0 kg and 0 <= current < target <= 200 µg/mL." };
  }
  // Vd ~ 0.15 L/kg (mg/L == mcg/mL)
  const vdL = 0.15 * weightKg;
  const loadingDoseMg = (targetMcgMl - currentMcgMl) * vdL;

  const tableData: TableData = {
    columns: ["Valproate Loading Dose", "Value"],
    rows: [
      ["Estimated Vd (0.15 L/kg)", `${vdL.toFixed(2)} L`],
      ["Loading Dose", `${loadingDoseMg.toFixed(0)} mg`],
    ],
  };

  return finiteOk({ ok: true, vdL, loadingDoseMg, tableData });
}
