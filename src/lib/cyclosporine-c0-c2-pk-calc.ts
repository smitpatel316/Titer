// Cyclosporine weight-based dosing, C2 proportional adjustment & AUC0-4 proxy (Roadmap D4-249).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CsaStartResult {
  totalDailyMg: number;
  q12hDoseMg: number;
  tableData: TableData;
}

export function computeCsaWeightDose(input: {
  weightKg: number;
  mgPerKgDay?: number;
}): Result<CsaStartResult> {
  const weightKg = input?.weightKg;
  const mgPerKgDay = input?.mgPerKgDay ?? 6;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(mgPerKgDay) || mgPerKgDay <= 0 || mgPerKgDay > 25) {
    return { ok: false, error: "Require weight > 0 kg and dose rate in (0, 25] mg/kg/day." };
  }
  const totalDailyMg = weightKg * mgPerKgDay;
  const q12hDoseMg = totalDailyMg / 2;

  const tableData: TableData = {
    columns: ["Cyclosporine Starting Dose", "Value"],
    rows: [
      [`Total Daily Dose (${mgPerKgDay} mg/kg/d)`, `${totalDailyMg.toFixed(0)} mg/day`],
      ["Divided q12h Dose", `${q12hDoseMg.toFixed(0)} mg q12h`],
    ],
  };

  return finiteOk({ ok: true, totalDailyMg, q12hDoseMg, tableData });
}

export interface CsaAdjResult {
  newDailyMg: number;
  newQ12hMg: number;
  ratio: number;
  warning: string | null;
  tableData: TableData;
}

export function computeCsaC2AbsorptionAdj(input: {
  currentDailyMg: number;
  currentC2NgMl: number;
  targetC2NgMl: number;
}): Result<CsaAdjResult> {
  const { currentDailyMg, currentC2NgMl, targetC2NgMl } = input ?? {};
  if (
    !Number.isFinite(currentDailyMg) || currentDailyMg <= 0 ||
    !Number.isFinite(currentC2NgMl) || currentC2NgMl <= 0 ||
    !Number.isFinite(targetC2NgMl) || targetC2NgMl <= 0
  ) {
    return { ok: false, error: "Require current dose, current C2, and target C2 strictly > 0." };
  }
  const ratio = targetC2NgMl / currentC2NgMl;
  const newDailyMg = currentDailyMg * ratio;
  const newQ12hMg = newDailyMg / 2;
  const warning = ratio > 2 || ratio < 0.5
    ? "Extreme C2 scaling ratio; verify levels/adherence before applying"
    : null;

  const tableData: TableData = {
    columns: ["Cyclosporine C2 Dose Adjustment", "Value"],
    rows: [
      ["Scaling Ratio (Target / Current C₂)", `${ratio.toFixed(3)}×`],
      ["Adjusted Daily Dose", `${newDailyMg.toFixed(0)} mg/day`],
      ["Adjusted q12h Dose", `${newQ12hMg.toFixed(0)} mg q12h`],
      // Sweep195: flag extreme proportional scaling instead of presenting
      // e.g. a 1500x dose as a routine adjustment.
      ...(warning ? [["Warning", warning] as string[]] : []),
    ],
  };

  return finiteOk({ ok: true, newDailyMg, newQ12hMg, ratio, warning, tableData });
}

export interface CsaAucResult {
  estimatedAuc04: number;
  tableData: TableData;
}

export function computeCsaAuc04C2Proxy(input: {
  c2NgMl: number;
}): Result<CsaAucResult> {
  const { c2NgMl } = input ?? {};
  if (!Number.isFinite(c2NgMl) || c2NgMl <= 0) {
    return { ok: false, error: "Require 2-hr post-dose C2 > 0 ng/mL." };
  }
  // Common Neoral transplant screening proxy: AUC0-4 ≈ 2.8 * C2 + 250 (ng·hr/mL)
  const estimatedAuc04 = 2.8 * c2NgMl + 250;

  const tableData: TableData = {
    columns: ["Cyclosporine AUC₀₋₄ Proxy", "Value"],
    rows: [
      ["Measured C₂ Level", `${c2NgMl.toFixed(0)} ng/mL`],
      ["Estimated AUC₀₋₄ (2.8·C₂ + 250)", `${estimatedAuc04.toFixed(0)} ng·hr/mL`],
    ],
  };

  return finiteOk({ ok: true, estimatedAuc04, tableData });
}
