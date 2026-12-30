// Theophylline loading dose, IV infusion rate & aminophylline salt conversion (Roadmap D4-239).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TheoLoadResult {
  vdL: number;
  theophyllineLoadMg: number;
  aminophyllineLoadMg: number;
  tableData: TableData;
}

export function computeTheophyllineLoadingDose(input: {
  weightKg: number;
  targetMgL?: number;
  currentMgL?: number;
}): Result<TheoLoadResult> {
  const weightKg = input?.weightKg;
  const targetMgL = input?.targetMgL ?? 12;
  const currentMgL = input?.currentMgL ?? 0;
  if (
    !Number.isFinite(weightKg) || weightKg <= 0 ||
    !Number.isFinite(targetMgL) || targetMgL <= 0 || targetMgL > 30 ||
    !Number.isFinite(currentMgL) || currentMgL < 0 || currentMgL >= targetMgL
  ) {
    return { ok: false, error: "Require weight > 0 kg and 0 <= current < target <= 30 mg/L." };
  }
  const vdL = 0.5 * weightKg;
  const theophyllineLoadMg = (targetMgL - currentMgL) * vdL;
  const aminophyllineLoadMg = theophyllineLoadMg / 0.8;
  if (![vdL, theophyllineLoadMg, aminophyllineLoadMg].every(Number.isFinite)) {
    return { ok: false, error: "Weight is too extreme to represent the loading dose (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Theophylline Loading Dose", "Value"],
    rows: [
      ["Estimated Vd (0.5 L/kg)", `${vdL.toFixed(1)} L`],
      ["Theophylline IV Load (S=1.0)", `${theophyllineLoadMg.toFixed(0)} mg`],
      ["Aminophylline Equivalent (S=0.8)", `${aminophyllineLoadMg.toFixed(0)} mg`],
    ],
  };

  return finiteOk({ ok: true, vdL, theophyllineLoadMg, aminophyllineLoadMg, tableData });
}

export interface TheoInfusionResult {
  clearanceLHr: number;
  theophyllineMgHr: number;
  aminophyllineMgHr: number;
  tableData: TableData;
}

export function computeTheophyllineInfusionRate(input: {
  weightKg: number;
  targetCssMgL?: number;
  smoker?: boolean;
}): Result<TheoInfusionResult> {
  const weightKg = input?.weightKg;
  const targetCssMgL = input?.targetCssMgL ?? 12;
  const smoker = input?.smoker ?? false;
  if (
    !Number.isFinite(weightKg) || weightKg <= 0 ||
    !Number.isFinite(targetCssMgL) || targetCssMgL <= 0 || targetCssMgL > 30
  ) {
    return { ok: false, error: "Require weight > 0 kg and target Css in (0, 30] mg/L." };
  }
  // Baseline non-smoker ~0.04 L/kg/hr; smoker ~0.064 L/kg/hr
  const clearanceLHr = (smoker ? 0.064 : 0.04) * weightKg;
  const theophyllineMgHr = targetCssMgL * clearanceLHr;
  const aminophyllineMgHr = theophyllineMgHr / 0.8;
  if (![clearanceLHr, theophyllineMgHr, aminophyllineMgHr].every(Number.isFinite)) {
    return { ok: false, error: "Weight is too extreme to represent the infusion rate (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Theophylline IV Infusion", "Value"],
    rows: [
      [`Estimated Clearance (${smoker ? "smoker" : "non-smoker"})`, `${clearanceLHr.toFixed(2)} L/hr`],
      ["Theophylline Rate", `${theophyllineMgHr.toFixed(1)} mg/hr`],
      ["Aminophylline Rate (S=0.8)", `${aminophyllineMgHr.toFixed(1)} mg/hr`],
    ],
  };

  return finiteOk({ ok: true, clearanceLHr, theophyllineMgHr, aminophyllineMgHr, tableData });
}

export interface AminoConvResult {
  theophyllineMg: number;
  aminophyllineMg: number;
  tableData: TableData;
}

export function computeAminophyllineSaltConv(input: {
  aminophyllineMg: number;
}): Result<AminoConvResult> {
  const { aminophyllineMg } = input ?? {};
  if (!Number.isFinite(aminophyllineMg) || aminophyllineMg < 0) {
    return { ok: false, error: "Require aminophylline mass >= 0 mg." };
  }
  const theophyllineMg = aminophyllineMg * 0.8;
  if (!Number.isFinite(theophyllineMg)) {
    return { ok: false, error: "Mass is too extreme to represent the conversion (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Aminophylline Salt Conversion", "Value"],
    rows: [
      ["Aminophylline Mass", `${aminophyllineMg.toFixed(1)} mg`],
      ["Active Theophylline (×0.80)", `${theophyllineMg.toFixed(1)} mg`],
    ],
  };

  return finiteOk({ ok: true, theophyllineMg, aminophyllineMg, tableData });
}
