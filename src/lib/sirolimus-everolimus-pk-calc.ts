// mTOR inhibitor (sirolimus / everolimus) TDM & dosing helper (Roadmap D4-255).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MtorStartDoseResult {
  maintenanceMgDay: number;
  loadingDoseMg: number;
  tableData: TableData;
}

export function computeMtorStartDose(input: {
  weightKg: number;
  mgPerKgDay?: number;
  loadingMultiplier?: number;
}): Result<MtorStartDoseResult> {
  const weightKg = input?.weightKg;
  const mgPerKgDay = input?.mgPerKgDay ?? 0.03;
  const loadingMultiplier = input?.loadingMultiplier ?? 3;
  if (
    !Number.isFinite(weightKg) || weightKg <= 0 ||
    !Number.isFinite(mgPerKgDay) || mgPerKgDay <= 0 ||
    !Number.isFinite(loadingMultiplier) || loadingMultiplier < 1
  ) {
    return { ok: false, error: "Require weight > 0 kg, mg/kg/day > 0, and loading multiplier >= 1." };
  }
  const maintenanceMgDay = weightKg * mgPerKgDay;
  const loadingDoseMg = maintenanceMgDay * loadingMultiplier;
  const tableData: TableData = {
    columns: ["mTOR Inhibitor Starting Regimen", "Value"],
    rows: [
      ["Weight / Regimen", `${weightKg} kg @ ${mgPerKgDay} mg/kg/day`],
      ["Maintenance Dose", `${maintenanceMgDay.toFixed(2)} mg/day`],
      [`Loading Dose (${loadingMultiplier}×)`, `${loadingDoseMg.toFixed(2)} mg`],
    ],
  };
  return finiteOk({ ok: true, maintenanceMgDay, loadingDoseMg, tableData });
}

export interface MtorTroughAdjustResult {
  newDoseMg: number;
  ratio: number;
  warning: string | null;
  tableData: TableData;
}

export function computeMtorTroughAdjust(input: {
  currentDoseMg: number;
  measuredTroughNgMl: number;
  targetTroughNgMl?: number;
}): Result<MtorTroughAdjustResult> {
  const currentDoseMg = input?.currentDoseMg;
  const measuredTroughNgMl = input?.measuredTroughNgMl;
  const targetTroughNgMl = input?.targetTroughNgMl ?? 8;
  if (
    !Number.isFinite(currentDoseMg) || currentDoseMg <= 0 ||
    !Number.isFinite(measuredTroughNgMl) || measuredTroughNgMl <= 0 ||
    !Number.isFinite(targetTroughNgMl) || targetTroughNgMl <= 0
  ) {
    return { ok: false, error: "Require current dose, measured trough, and target trough > 0." };
  }
  const ratio = targetTroughNgMl / measuredTroughNgMl;
  const newDoseMg = currentDoseMg * ratio;
  // Sweep195: proportional adjustment was uncapped and silent (a
  // 0.1 ng/mL trough suggested 80x the dose). Defaults in this tool
  // are sirolimus values; everolimus half-life/targets differ.
  const warning =
    ratio > 2 || ratio < 0.5
      ? "Large proportional change: verify trough timing/adherence and recheck levels before applying; defaults are sirolimus values (everolimus half-life and targets differ)."
      : null;
  const tableData: TableData = {
    columns: ["mTOR Trough Proportional Adjustment", "Value"],
    rows: [
      ["Current → New Dose", `${currentDoseMg.toFixed(2)} → ${newDoseMg.toFixed(2)} mg/day`],
      ["Measured → Target Cmin", `${measuredTroughNgMl.toFixed(1)} → ${targetTroughNgMl.toFixed(1)} ng/mL`],
      ...(warning ? [["Warning", warning] as [string, string]] : []),
    ],
  };
  return finiteOk({ ok: true, newDoseMg, ratio, warning, tableData });
}

export interface MtorSteadyStateResult {
  timeToSsDays: number;
  daysToTargetPct: number;
  tableData: TableData;
}

export function computeMtorSteadyStateWashout(input: {
  halfLifeHours?: number;
  pctRemaining?: number;
}): Result<MtorSteadyStateResult> {
  const halfLifeHours = input?.halfLifeHours ?? 62;
  const pctRemaining = input?.pctRemaining ?? 10;
  if (
    !Number.isFinite(halfLifeHours) || halfLifeHours <= 0 ||
    !Number.isFinite(pctRemaining) || pctRemaining <= 0 || pctRemaining >= 100
  ) {
    return { ok: false, error: "Require half-life > 0 h and remaining % strictly between 0 and 100." };
  }
  const timeToSsDays = (5 * halfLifeHours) / 24;
  const daysToTargetPct = (halfLifeHours * Math.log2(100 / pctRemaining)) / 24;
  const tableData: TableData = {
    columns: ["mTOR Steady-State & Washout", "Value"],
    rows: [
      ["Half-life", `${halfLifeHours.toFixed(1)} h`],
      ["Time to Steady State (5 t½)", `${timeToSsDays.toFixed(1)} days`],
      [`Washout to ${pctRemaining}% remaining`, `${daysToTargetPct.toFixed(1)} days`],
    ],
  };
  return finiteOk({ ok: true, timeToSsDays, daysToTargetPct, tableData });
}
