// Busulfan conditioning PK/AUC dosing & 4-day cumulative exposure (Roadmap D4-259).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const BUSULFAN_MW = 246.304; // g/mol

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BuStartResult {
  doseMg: number;
  tableData: TableData;
}

export function computeBuStartDose(input: {
  weightKg: number;
  mgPerKg?: number;
}): Result<BuStartResult> {
  const weightKg = input?.weightKg;
  const mgPerKg = input?.mgPerKg ?? 3.2;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(mgPerKg) || mgPerKg <= 0) {
    return { ok: false, error: "Require weight > 0 kg and mg/kg > 0." };
  }
  const doseMg = weightKg * mgPerKg;
  const tableData: TableData = {
    columns: ["Busulfan Starting Dose (q24h)", "Value"],
    rows: [
      ["Weight / Regimen", `${weightKg} kg × ${mgPerKg} mg/kg`],
      ["Calculated Daily Dose", `${doseMg.toFixed(1)} mg`],
    ],
  };
  return finiteOk({ ok: true, doseMg, tableData });
}

export interface BuAdjResult {
  newDoseMg: number;
  ratio: number;
  tableData: TableData;
}

export function computeBuAucAdjust(input: {
  currentDoseMg: number;
  observedAucUmMin: number;
  targetAucUmMin?: number;
}): Result<BuAdjResult> {
  const currentDoseMg = input?.currentDoseMg;
  const observedAucUmMin = input?.observedAucUmMin;
  const targetAucUmMin = input?.targetAucUmMin ?? 4800;
  if (
    !Number.isFinite(currentDoseMg) || currentDoseMg <= 0 ||
    !Number.isFinite(observedAucUmMin) || observedAucUmMin <= 0 ||
    !Number.isFinite(targetAucUmMin) || targetAucUmMin <= 0
  ) {
    return { ok: false, error: "Require current dose, observed AUC, and target AUC > 0." };
  }
  const ratio = targetAucUmMin / observedAucUmMin;
  const newDoseMg = currentDoseMg * ratio;
  const tableData: TableData = {
    columns: ["Busulfan AUC-Targeted Adjustment", "Value"],
    rows: [
      ["Observed → Target AUC", `${observedAucUmMin} → ${targetAucUmMin} µM·min`],
      ["Adjusted Dose", `${newDoseMg.toFixed(1)} mg (${(ratio * 100).toFixed(0)}%)`],
    ],
  };
  return finiteOk({ ok: true, newDoseMg, ratio, tableData });
}

export interface BuCumResult {
  cumUmMin: number;
  cumMgHrL: number;
  tableData: TableData;
}

export function computeBuCumulativeExposure(input: {
  dailyAucUmMin: number;
  days?: number;
}): Result<BuCumResult> {
  const dailyAucUmMin = input?.dailyAucUmMin;
  const days = input?.days ?? 4;
  if (!Number.isFinite(dailyAucUmMin) || dailyAucUmMin <= 0 || !Number.isFinite(days) || days <= 0 || !Number.isInteger(days)) {
    return { ok: false, error: "Require daily AUC > 0 and a whole number of conditioning days > 0." };
  }
  const cumUmMin = dailyAucUmMin * days;
  const cumMgHrL = (cumUmMin * BUSULFAN_MW) / 60000;
  const tableData: TableData = {
    columns: ["Busulfan Cumulative Exposure", "Value"],
    rows: [
      [`Cumulative AUC (${days} d)`, `${cumUmMin.toFixed(0)} µM·min`],
      ["Equivalent Cumulative AUC", `${cumMgHrL.toFixed(2)} mg·h/L`],
    ],
  };
  return finiteOk({ ok: true, cumUmMin, cumMgHrL, tableData });
}
