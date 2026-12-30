// Carbamazepine autoinduction PK, maintenance dosing & steady-state Css (Roadmap D4-243).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CbzAutoClResult {
  initialClLHr: number;
  inducedClLHr: number;
  initialHalfLifeHr: number;
  inducedHalfLifeHr: number;
  tableData: TableData;
}

export function computeCbzInitialVsInducedCl(input: {
  weightKg: number;
  coInducer?: boolean;
}): Result<CbzAutoClResult> {
  const weightKg = input?.weightKg;
  const coInducer = input?.coInducer ?? false;
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return { ok: false, error: "Require body weight > 0 kg." };
  }
  const vdL = 1.4 * weightKg;
  const initialClLHr = 0.028 * weightKg;
  const inducedClLHr = (coInducer ? 0.1 : 0.064) * weightKg;
  const initialHalfLifeHr = (Math.LN2 * vdL) / initialClLHr;
  const inducedHalfLifeHr = (Math.LN2 * vdL) / inducedClLHr;

  const tableData: TableData = {
    columns: ["Carbamazepine Autoinduction", "Clearance (L/hr)", "Half-Life (hr)"],
    rows: [
      ["Initial (naive)", String(Number(initialClLHr.toPrecision(4))), String(Number(initialHalfLifeHr.toPrecision(4)))],
      [`Autoinduced (${coInducer ? "polytherapy" : "monotherapy"})`, String(Number(inducedClLHr.toPrecision(4))), String(Number(inducedHalfLifeHr.toPrecision(4)))],
    ],
  };

  return finiteOk({ ok: true, initialClLHr, inducedClLHr, initialHalfLifeHr, inducedHalfLifeHr, tableData });
}

export interface CbzMaintResult {
  dailyDoseMg: number;
  tableData: TableData;
}

export function computeCbzMaintenanceDose(input: {
  targetCssMgL: number;
  clearanceLHr: number;
  bioavailability?: number;
}): Result<CbzMaintResult> {
  const targetCssMgL = input?.targetCssMgL;
  const clearanceLHr = input?.clearanceLHr;
  const F = input?.bioavailability ?? 0.8;
  if (
    !Number.isFinite(targetCssMgL) || targetCssMgL <= 0 || targetCssMgL > 20 ||
    !Number.isFinite(clearanceLHr) || clearanceLHr <= 0 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require target Css in (0, 20] mg/L, CL > 0 L/hr, F in (0, 1]." };
  }
  const dailyDoseMg = (targetCssMgL * clearanceLHr * 24) / F;

  const tableData: TableData = {
    columns: ["Carbamazepine Maintenance Dose", "Value"],
    rows: [
      ["Target Css", `${targetCssMgL.toFixed(1)} mg/L`],
      [`Estimated Total Daily Dose (F=${F})`, `${String(Number(dailyDoseMg.toPrecision(4)))} mg/day${dailyDoseMg > 1600 ? " (caution: above usual 1600 mg/day maximum)" : ""}`],
    ],
  };

  return finiteOk({ ok: true, dailyDoseMg, tableData });
}

export interface CbzCssResult {
  predictedCssMgL: number;
  rangeStatus: string;
  tableData: TableData;
}

export function computeCbzSteadyStateCss(input: {
  dailyDoseMg: number;
  clearanceLHr: number;
  bioavailability?: number;
}): Result<CbzCssResult> {
  const dailyDoseMg = input?.dailyDoseMg;
  const clearanceLHr = input?.clearanceLHr;
  const F = input?.bioavailability ?? 0.8;
  if (
    !Number.isFinite(dailyDoseMg) || dailyDoseMg <= 0 ||
    !Number.isFinite(clearanceLHr) || clearanceLHr <= 0 ||
    !Number.isFinite(F) || F <= 0 || F > 1
  ) {
    return { ok: false, error: "Require daily dose > 0 mg, CL > 0 L/hr, F in (0, 1]." };
  }
  const predictedCssMgL = (F * dailyDoseMg) / (clearanceLHr * 24);
  const rangeStatus =
    predictedCssMgL < 4
      ? "Subtherapeutic (<4 mg/L)"
      : predictedCssMgL <= 12
        ? "Therapeutic (4–12 mg/L)"
        : "Supratherapeutic (>12 mg/L)";

  const tableData: TableData = {
    columns: ["Carbamazepine Steady-State Css", "Value"],
    rows: [
      ["Predicted Css", `${String(Number(predictedCssMgL.toPrecision(4)))} mg/L`],
      ["Clinical Status", rangeStatus],
    ],
  };

  return finiteOk({ ok: true, predictedCssMgL, rangeStatus, tableData });
}
