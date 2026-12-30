// Lithium renal clearance (Zermatten/Jelliffe), maintenance dose & Css PK (Roadmap D4-237).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LithiumClResult {
  lithiumClLDay: number;
  lithiumClMlMin: number;
  tableData: TableData;
}

export function computeLithiumZermattenCl(input: {
  crclMlMin: number;
}): Result<LithiumClResult> {
  const { crclMlMin } = input ?? {};
  if (!Number.isFinite(crclMlMin) || crclMlMin <= 0 || crclMlMin > 250) {
    return { ok: false, error: "Require CrCl in (0, 250] mL/min." };
  }
  // Lithium clearance is ~25% of GFR/CrCl
  const lithiumClMlMin = 0.25 * crclMlMin;
  const lithiumClLDay = (lithiumClMlMin * 1440) / 1000;

  const tableData: TableData = {
    columns: ["Lithium Renal Clearance", "Value"],
    rows: [
      ["Estimated Lithium CL (0.25·CrCl)", `${lithiumClMlMin.toFixed(1)} mL/min`],
      ["Daily Lithium Clearance", `${lithiumClLDay.toFixed(1)} L/day`],
    ],
  };

  return finiteOk({ ok: true, lithiumClLDay, lithiumClMlMin, tableData });
}

export interface LithiumDoseResult {
  dailyLi2co3Mg: number;
  dailyMeq: number;
  tableData: TableData;
}

export function computeLithiumMaintenanceDose(input: {
  targetCssMeqL: number;
  lithiumClLDay: number;
  bioavailability?: number;
}): Result<LithiumDoseResult> {
  const targetCssMeqL = input?.targetCssMeqL;
  const lithiumClLDay = input?.lithiumClLDay;
  const F = input?.bioavailability ?? 1.0;
  if (
    !Number.isFinite(targetCssMeqL) || targetCssMeqL <= 0 || targetCssMeqL > 2.5 ||
    !Number.isFinite(lithiumClLDay) || lithiumClLDay <= 0 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require target Css in (0, 2.5] mEq/L, CL > 0 L/day, F in (0, 1]." };
  }
  // 300 mg Li2CO3 = 8.12 mEq Li+
  const dailyMeq = (targetCssMeqL * lithiumClLDay) / F;
  const dailyLi2co3Mg = dailyMeq * (300 / 8.12);
  if (!Number.isFinite(dailyMeq) || !Number.isFinite(dailyLi2co3Mg)) {
    return { ok: false, error: "Inputs are too extreme to represent the maintenance dose (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Lithium Carbonate Maintenance", "Value"],
    rows: [
      ["Target Daily Lithium", `${dailyMeq.toFixed(1)} mEq/day`],
      ["Equivalent Li₂CO₃ Dose", `${dailyLi2co3Mg.toFixed(0)} mg/day`],
    ],
  };

  return finiteOk({ ok: true, dailyLi2co3Mg, dailyMeq, tableData });
}

export interface LithiumCssResult {
  predictedCssMeqL: number;
  therapeuticTier: string;
  tableData: TableData;
}

export function computeLithiumSteadyStateCss(input: {
  dailyLi2co3Mg: number;
  lithiumClLDay: number;
  bioavailability?: number;
}): Result<LithiumCssResult> {
  const dailyLi2co3Mg = input?.dailyLi2co3Mg;
  const lithiumClLDay = input?.lithiumClLDay;
  const F = input?.bioavailability ?? 1.0;
  if (
    !Number.isFinite(dailyLi2co3Mg) || dailyLi2co3Mg <= 0 ||
    !Number.isFinite(lithiumClLDay) || lithiumClLDay <= 0 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require Li₂CO₃ dose > 0 mg/day, CL > 0 L/day, F in (0, 1]." };
  }
  const dailyMeq = dailyLi2co3Mg * (8.12 / 300);
  const predictedCssMeqL = (F * dailyMeq) / lithiumClLDay;
  if (!Number.isFinite(dailyMeq) || !Number.isFinite(predictedCssMeqL)) {
    return { ok: false, error: "Inputs are too extreme to represent predicted Css (overflow)." };
  }
  const therapeuticTier =
    predictedCssMeqL < 0.6
      ? "Subtherapeutic (<0.6 mEq/L)"
      : predictedCssMeqL <= 1.2
        ? "Therapeutic (0.6–1.2 mEq/L)"
        : predictedCssMeqL <= 1.5
          ? "Elevated / Caution (1.2–1.5 mEq/L)"
          : "Toxic Risk (>1.5 mEq/L)";

  const tableData: TableData = {
    columns: ["Lithium Steady-State Css", "Value"],
    rows: [
      ["Predicted Css", `${predictedCssMeqL.toFixed(2)} mEq/L`],
      ["Clinical Status", therapeuticTier],
    ],
  };

  return finiteOk({ ok: true, predictedCssMeqL, therapeuticTier, tableData });
}
