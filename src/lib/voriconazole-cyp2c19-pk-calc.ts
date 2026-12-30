// Voriconazole CYP2C19-informed TDM, trough adjustment & hepatic scaling (Roadmap D4-257).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface VoriStartResult {
  loadingDoseMg: number;
  maintenanceDoseMg: number;
  tableData: TableData;
}

export function computeVoriStartDose(input: {
  weightKg: number;
  loadMgKg?: number;
  maintMgKg?: number;
}): Result<VoriStartResult> {
  const weightKg = input?.weightKg;
  const loadMgKg = input?.loadMgKg ?? 6;
  const maintMgKg = input?.maintMgKg ?? 4;
  if (
    !Number.isFinite(weightKg) || weightKg <= 0 ||
    !Number.isFinite(loadMgKg) || loadMgKg <= 0 ||
    !Number.isFinite(maintMgKg) || maintMgKg <= 0
  ) {
    return { ok: false, error: "Require weight, loading mg/kg, and maintenance mg/kg strictly > 0." };
  }
  const loadingDoseMg = weightKg * loadMgKg;
  const maintenanceDoseMg = weightKg * maintMgKg;
  const tableData: TableData = {
    columns: ["Voriconazole Weight-Based Start", "Value"],
    rows: [
      ["Loading Dose (q12h × 2)", `${loadingDoseMg.toFixed(0)} mg`],
      ["Maintenance Dose (q12h)", `${maintenanceDoseMg.toFixed(0)} mg`],
    ],
  };
  return finiteOk({ ok: true, loadingDoseMg, maintenanceDoseMg, tableData });
}

export interface VoriTroughResult {
  newDoseMg: number;
  inRange: boolean;
  tableData: TableData;
}

export function computeVoriTroughAdjust(input: {
  currentDoseMg: number;
  measuredTroughMgL: number;
  targetTroughMgL?: number;
}): Result<VoriTroughResult> {
  const currentDoseMg = input?.currentDoseMg;
  const measuredTroughMgL = input?.measuredTroughMgL;
  const targetTroughMgL = input?.targetTroughMgL ?? 2.5;
  if (
    !Number.isFinite(currentDoseMg) || currentDoseMg <= 0 ||
    !Number.isFinite(measuredTroughMgL) || measuredTroughMgL <= 0 ||
    !Number.isFinite(targetTroughMgL) || targetTroughMgL <= 0
  ) {
    return { ok: false, error: "Require dose, measured trough, and target trough > 0." };
  }
  const inRange = measuredTroughMgL >= 1.0 && measuredTroughMgL <= 5.5;
  const newDoseMg = currentDoseMg * (targetTroughMgL / measuredTroughMgL);
  const tableData: TableData = {
    columns: ["Voriconazole Trough Adjustment", "Value"],
    rows: [
      ["Measured Cmin (1.0–5.5 mg/L)", `${measuredTroughMgL.toFixed(2)} mg/L (${inRange ? "In range" : "Out of range"})`],
      ["Suggested Proportional Dose", `${newDoseMg.toFixed(0)} mg q12h`],
    ],
  };
  return finiteOk({ ok: true, newDoseMg, inRange, tableData });
}

export interface VoriHepaticResult {
  reducedMaintMg: number;
  tableData: TableData;
}

export function computeVoriHepaticChildPugh(input: {
  standardMaintMg: number;
  reductionPct?: number;
}): Result<VoriHepaticResult> {
  const standardMaintMg = input?.standardMaintMg;
  const reductionPct = input?.reductionPct ?? 50;
  if (
    !Number.isFinite(standardMaintMg) || standardMaintMg <= 0 ||
    !Number.isFinite(reductionPct) || reductionPct < 0 || reductionPct >= 100
  ) {
    return { ok: false, error: "Require standard maintenance dose > 0 mg and reduction % in [0, 100)." };
  }
  const reducedMaintMg = standardMaintMg * (1 - reductionPct / 100);
  const tableData: TableData = {
    columns: ["Voriconazole Hepatic Adjustment", "Value"],
    rows: [
      ["Child-Pugh A/B Maintenance", `${reducedMaintMg.toFixed(0)} mg q12h (-${reductionPct}%)`],
      ["Loading Dose", "Standard (unchanged)"],
    ],
  };
  return finiteOk({ ok: true, reducedMaintMg, tableData });
}
