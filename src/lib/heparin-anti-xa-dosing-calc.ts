// Unfractionated heparin (UFH) anti-Xa & renal enoxaparin dosing (Roadmap D4-251).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface UfhStartResult {
  bolusUnits: number;
  infusionUnitsHr: number;
  tableData: TableData;
}

export function computeUfhBolusInfusion(input: {
  weightKg: number;
  bolusUnitsKg?: number;
  infusionUnitsKgHr?: number;
}): Result<UfhStartResult> {
  const weightKg = input?.weightKg;
  const bolusUnitsKg = input?.bolusUnitsKg ?? 80;
  const infusionUnitsKgHr = input?.infusionUnitsKgHr ?? 18;
  if (
    !Number.isFinite(weightKg) || weightKg <= 0 ||
    !Number.isFinite(bolusUnitsKg) || bolusUnitsKg < 0 ||
    !Number.isFinite(infusionUnitsKgHr) || infusionUnitsKgHr <= 0
  ) {
    return { ok: false, error: "Require weight > 0 kg, bolus >= 0, infusion rate > 0 U/kg/hr." };
  }
  const bolusUnits = Math.round((weightKg * bolusUnitsKg) / 100) * 100;
  const infusionUnitsHr = Math.round((weightKg * infusionUnitsKgHr) / 50) * 50;

  const tableData: TableData = {
    columns: ["UFH VTE Initial Protocol (80/18)", "Value"],
    rows: [
      [`IV Bolus (${bolusUnitsKg} U/kg, nearest 100)`, `${bolusUnits} units`],
      [`IV Infusion (${infusionUnitsKgHr} U/kg/hr, nearest 50)`, `${infusionUnitsHr} units/hr`],
    ],
  };

  return finiteOk({ ok: true, bolusUnits, infusionUnitsHr, tableData });
}

export interface UfhAntiXaResult {
  action: string;
  newInfusionUnitsHr: number;
  tableData: TableData;
}

export function computeUfhAntiXaTitration(input: {
  antiXaIUml: number;
  currentRateUnitsHr: number;
  weightKg: number;
}): Result<UfhAntiXaResult> {
  const { antiXaIUml, currentRateUnitsHr, weightKg } = input ?? {};
  if (
    !Number.isFinite(antiXaIUml) || antiXaIUml < 0 ||
    !Number.isFinite(currentRateUnitsHr) || currentRateUnitsHr <= 0 ||
    !Number.isFinite(weightKg) || weightKg <= 0
  ) {
    return { ok: false, error: "Require anti-Xa >= 0 IU/mL, current rate > 0 U/hr, weight > 0 kg." };
  }
  let deltaPerKg = 0;
  let action = "No change (therapeutic 0.30–0.70)";
  if (antiXaIUml < 0.2) {
    deltaPerKg = 4;
    action = "Bolus 40 U/kg + ↑4 U/kg/hr";
  } else if (antiXaIUml < 0.3) {
    deltaPerKg = 2;
    action = "↑2 U/kg/hr";
  } else if (antiXaIUml <= 0.7) {
    deltaPerKg = 0;
  } else if (antiXaIUml <= 0.9) {
    deltaPerKg = -2;
    action = "↓2 U/kg/hr";
  } else {
    deltaPerKg = -3;
    action = "Hold 60 min + ↓3 U/kg/hr";
  }
  const newInfusionUnitsHr = Math.max(0, Math.round((currentRateUnitsHr + deltaPerKg * weightKg) / 50) * 50);

  const tableData: TableData = {
    columns: ["UFH Anti-Xa Titration", "Value"],
    rows: [
      ["Measured Anti-Xa", `${antiXaIUml.toFixed(2)} IU/mL`],
      ["Protocol Adjustment", action],
      ["New Infusion Rate", `${newInfusionUnitsHr} units/hr`],
    ],
  };

  return finiteOk({ ok: true, action, newInfusionUnitsHr, tableData });
}

export interface LmwhResult {
  doseMg: number;
  interval: string;
  tableData: TableData;
}

export function computeLmwhEnoxaparinRenal(input: {
  weightKg: number;
  crclMlMin: number;
}): Result<LmwhResult> {
  const { weightKg, crclMlMin } = input ?? {};
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(crclMlMin) || crclMlMin <= 0) {
    return { ok: false, error: "Require weight > 0 kg and CrCl > 0 mL/min." };
  }
  const doseMg = Math.round((weightKg * 1) / 10) * 10; // 1 mg/kg rounded to nearest 10 mg
  const interval = crclMlMin < 30 ? "q24h (renal CrCl < 30)" : "q12h (standard)";

  const tableData: TableData = {
    columns: ["Enoxaparin Therapeutic Dosing", "Value"],
    rows: [
      ["Weight-Based Dose (1 mg/kg)", `${doseMg} mg`],
      ["Dosing Interval", interval],
    ],
  };

  return finiteOk({ ok: true, doseMg, interval, tableData });
}
