// Tacrolimus weight-based dosing, dose-to-trough adjustment & AUC0-12 estimate (Roadmap D4-247).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TacWeightResult {
  totalDailyMg: number;
  q12hDoseMg: number;
  tableData: TableData;
}

export function computeTacrolimusWeightDose(input: {
  weightKg: number;
  mgPerKgDay?: number;
}): Result<TacWeightResult> {
  const weightKg = input?.weightKg;
  const mgPerKgDay = input?.mgPerKgDay ?? 0.1;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(mgPerKgDay) || mgPerKgDay <= 0 || mgPerKgDay > 0.5) {
    return { ok: false, error: "Require weight > 0 kg and dose rate in (0, 0.5] mg/kg/day." };
  }
  const totalDailyMg = weightKg * mgPerKgDay;
  const q12hDoseMg = totalDailyMg / 2;

  const tableData: TableData = {
    columns: ["Tacrolimus Starting Dose", "Value"],
    rows: [
      [`Total Daily Dose (${mgPerKgDay} mg/kg/d)`, `${String(Number(totalDailyMg.toPrecision(4)))} mg/day`],
      ["Divided q12h Dose", `${String(Number(q12hDoseMg.toPrecision(4)))} mg q12h`],
    ],
  };

  return finiteOk({ ok: true, totalDailyMg, q12hDoseMg, tableData });
}

export interface TacAdjResult {
  newDailyDoseMg: number;
  newQ12hMg: number;
  doseRatio: number;
  tableData: TableData;
}

export function computeTacrolimusDoseRatioAdj(input: {
  currentDailyMg: number;
  currentC0NgMl: number;
  targetC0NgMl: number;
}): Result<TacAdjResult> {
  const { currentDailyMg, currentC0NgMl, targetC0NgMl } = input ?? {};
  if (
    !Number.isFinite(currentDailyMg) || currentDailyMg <= 0 ||
    !Number.isFinite(currentC0NgMl) || currentC0NgMl <= 0 ||
    !Number.isFinite(targetC0NgMl) || targetC0NgMl <= 0 || targetC0NgMl > 30
  ) {
    return { ok: false, error: "Require current dose > 0, current C0 > 0, target C0 in (0, 30] ng/mL." };
  }
  const doseRatio = targetC0NgMl / currentC0NgMl;
  const newDailyDoseMg = currentDailyMg * doseRatio;
  const newQ12hMg = newDailyDoseMg / 2;

  const tableData: TableData = {
    columns: ["Tacrolimus Proportional Adjustment", "Value"],
    rows: [
      ["Scaling Factor (Target / Current C₀)", `${doseRatio.toFixed(3)}×`],
      ["Adjusted Daily Dose", `${String(Number(newDailyDoseMg.toPrecision(4)))} mg/day${doseRatio > 2 || doseRatio < 0.5 ? " (caution: >2x adjustment; verify trough timing/level and recheck)" : ""}`],
      ["Adjusted q12h Dose", `${String(Number(newQ12hMg.toPrecision(4)))} mg q12h`],
    ],
  };

  return finiteOk({ ok: true, newDailyDoseMg, newQ12hMg, doseRatio, tableData });
}

export interface TacAucResult {
  estimatedAuc012: number;
  status: string;
  tableData: TableData;
}

export function computeTacrolimusAucTroughEst(input: {
  c0NgMl: number;
}): Result<TacAucResult> {
  const { c0NgMl } = input ?? {};
  if (!Number.isFinite(c0NgMl) || c0NgMl <= 0 || c0NgMl > 40) {
    return { ok: false, error: "Require trough C0 in (0, 40] ng/mL." };
  }
  // Common renal-transplant linear screening proxy: AUC0-12 ≈ 14.1 * C0 + 28.4 (ng·hr/mL)
  const estimatedAuc012 = 14.1 * c0NgMl + 28.4;
  const status =
    estimatedAuc012 < 120
      ? "Low Exposure (<120 ng·hr/mL)"
      : estimatedAuc012 <= 200
        ? "Typical Target (120–200 ng·hr/mL)"
        : "High Exposure (>200 ng·hr/mL)";

  const tableData: TableData = {
    columns: ["Tacrolimus AUC₀₋₁₂ Proxy", "Value"],
    rows: [
      ["Estimated AUC₀₋₁₂ (14.1·C₀ + 28.4)", `${estimatedAuc012.toFixed(1)} ng·hr/mL`],
      ["Exposure Tier", status],
    ],
  };

  return finiteOk({ ok: true, estimatedAuc012, status, tableData });
}
