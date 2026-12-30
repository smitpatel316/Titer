// Digoxin Jelliffe/Koup Vd loading, renal maintenance & steady-state Css PK (Roadmap D4-235).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DigoxinLoadingResult {
  vdL: number;
  totalLoadMcg: number;
  firstDoseMcg: number;
  followDoseMcg: number;
  tableData: TableData;
}

export function computeDigoxinLoadingDose(input: {
  ibwKg: number;
  crclMlMin: number;
  targetNgMl?: number;
  bioavailability?: number;
}): Result<DigoxinLoadingResult> {
  const ibwKg = input?.ibwKg;
  const crclMlMin = input?.crclMlMin;
  const targetNgMl = input?.targetNgMl ?? 1.0;
  const F = input?.bioavailability ?? 0.7;
  if (
    !Number.isFinite(ibwKg) || ibwKg <= 0 ||
    !Number.isFinite(crclMlMin) || crclMlMin < 0 ||
    !Number.isFinite(targetNgMl) || targetNgMl <= 0 || targetNgMl > 5 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require IBW > 0 kg, CrCl >= 0, target in (0, 5] ng/mL, F in (0, 1]." };
  }
  const vdL = 3.8 * ibwKg + 3.1 * crclMlMin;
  const totalLoadMcg = (targetNgMl * vdL) / F;
  if (!Number.isFinite(vdL) || !Number.isFinite(totalLoadMcg)) {
    return { ok: false, error: "Inputs are too extreme to represent the loading dose (overflow)." };
  }
  const firstDoseMcg = totalLoadMcg * 0.5;
  const followDoseMcg = totalLoadMcg * 0.25;

  const tableData: TableData = {
    columns: ["Digoxin Loading Regimen", "Value"],
    rows: [
      ["Estimated Vd (Koup)", `${vdL.toFixed(1)} L`],
      [`Total Loading Dose (F=${F})`, `${totalLoadMcg.toFixed(0)} mcg`],
      ["Split Schedule (50%/25%/25% q6h)", `${firstDoseMcg.toFixed(0)} / ${followDoseMcg.toFixed(0)} / ${followDoseMcg.toFixed(0)} mcg`],
    ],
  };

  return finiteOk({ ok: true, vdL, totalLoadMcg, firstDoseMcg, followDoseMcg, tableData });
}

export interface DigoxinMaintenanceResult {
  clearanceMlMin: number;
  dailyDoseMcg: number;
  tableData: TableData;
}

export function computeDigoxinClearanceMaintenance(input: {
  ibwKg: number;
  crclMlMin: number;
  targetCssNgMl?: number;
  bioavailability?: number;
  hasChf?: boolean;
}): Result<DigoxinMaintenanceResult> {
  const ibwKg = input?.ibwKg;
  const crclMlMin = input?.crclMlMin;
  const targetCssNgMl = input?.targetCssNgMl ?? 0.8;
  const F = input?.bioavailability ?? 0.7;
  const hasChf = input?.hasChf ?? true;
  if (
    !Number.isFinite(ibwKg) || ibwKg <= 0 ||
    !Number.isFinite(crclMlMin) || crclMlMin < 0 ||
    !Number.isFinite(targetCssNgMl) || targetCssNgMl <= 0 || targetCssNgMl > 5 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require IBW > 0 kg, CrCl >= 0, target Css in (0, 5] ng/mL, F in (0, 1]." };
  }
  const clearanceMlMin = hasChf ? 0.33 * ibwKg + 0.9 * crclMlMin : 0.8 * ibwKg + crclMlMin;
  const dailyDoseMcg = (targetCssNgMl * clearanceMlMin * 1440) / (F * 1000);
  if (!Number.isFinite(clearanceMlMin) || !Number.isFinite(dailyDoseMcg)) {
    return { ok: false, error: "Inputs are too extreme to represent the maintenance dose (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Digoxin Maintenance Dose", "Value"],
    rows: [
      [`Clearance (${hasChf ? "CHF" : "non-CHF"})`, `${clearanceMlMin.toFixed(1)} mL/min`],
      [`Daily Maintenance Dose (F=${F})`, `${dailyDoseMcg.toFixed(0)} mcg/day`],
    ],
  };

  return finiteOk({ ok: true, clearanceMlMin, dailyDoseMcg, tableData });
}

export interface DigoxinCssResult {
  predictedCssNgMl: number;
  rangeStatus: string;
  tableData: TableData;
}

export function computeDigoxinCssPredict(input: {
  dailyDoseMcg: number;
  clearanceMlMin: number;
  bioavailability?: number;
}): Result<DigoxinCssResult> {
  const dailyDoseMcg = input?.dailyDoseMcg;
  const clearanceMlMin = input?.clearanceMlMin;
  const F = input?.bioavailability ?? 0.7;
  if (
    !Number.isFinite(dailyDoseMcg) || dailyDoseMcg <= 0 ||
    !Number.isFinite(clearanceMlMin) || clearanceMlMin <= 0 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require daily dose > 0 mcg, clearance > 0 mL/min, F in (0, 1]." };
  }
  const predictedCssNgMl = (F * dailyDoseMcg * 1000) / (clearanceMlMin * 1440);
  if (!Number.isFinite(predictedCssNgMl)) {
    return { ok: false, error: "Inputs are too extreme to represent predicted Css (overflow)." };
  }
  const rangeStatus =
    predictedCssNgMl < 0.5
      ? "Subtherapeutic (<0.5 ng/mL)"
      : predictedCssNgMl <= 0.9
        ? "HF Target (0.5–0.9 ng/mL)"
        : predictedCssNgMl <= 2.0
          ? "AF Range (0.9–2.0 ng/mL)"
          : "Supratherapeutic (>2.0 ng/mL)";

  const tableData: TableData = {
    columns: ["Digoxin Steady-State Prediction", "Value"],
    rows: [
      ["Predicted Css", `${predictedCssNgMl.toFixed(2)} ng/mL`],
      ["Clinical Status", rangeStatus],
    ],
  };

  return finiteOk({ ok: true, predictedCssNgMl, rangeStatus, tableData });
}
