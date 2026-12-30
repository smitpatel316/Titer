// Flucytosine TDM & renal interval calculator (Roadmap D4-281).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FlucytosinePeakResult {
  status: "Subtherapeutic (<30 mg/L)" | "Therapeutic (30-80 mg/L)" | "Elevated (80-100 mg/L)" | "Myelotoxic (>=100 mg/L)";
  tableData: TableData;
}

export function computeFlucytosinePeakCheck(input: {
  peakMgL: number;
}): Result<FlucytosinePeakResult> {
  const peak = input?.peakMgL;
  if (!Number.isFinite(peak) || peak < 0) {
    return { ok: false, error: "2-hr peak must be finite and >= 0 mg/L." };
  }
  const status: FlucytosinePeakResult["status"] =
    peak >= 100 ? "Myelotoxic (>=100 mg/L)"
      : peak > 80 ? "Elevated (80-100 mg/L)"
      : peak >= 30 ? "Therapeutic (30-80 mg/L)"
      : "Subtherapeutic (<30 mg/L)";
  const tableData: TableData = {
    columns: ["Flucytosine 2-hr Peak", "Value"],
    rows: [
      ["Measured Peak (C2h)", `${peak.toFixed(1)} mg/L`],
      ["Status", status],
    ],
  };
  return finiteOk({ ok: true, status, tableData });
}

export interface FlucytosineRenalResult {
  interval: string;
  tableData: TableData;
}

export function computeFlucytosineRenalInterval(input: {
  crclMlMin: number;
}): Result<FlucytosineRenalResult> {
  const crcl = input?.crclMlMin;
  if (!Number.isFinite(crcl) || crcl < 0) {
    return { ok: false, error: "CrCl must be finite and >= 0 mL/min." };
  }
  const interval =
    crcl > 40 ? "q6h (standard)"
      : crcl >= 20 ? "q12h"
      : crcl >= 10 ? "q24h"
      : "Post-HD / TDM-guided";
  const tableData: TableData = {
    columns: ["Flucytosine Renal Band", "Interval"],
    rows: [[`CrCl ${crcl.toFixed(0)} mL/min`, interval]],
  };
  return finiteOk({ ok: true, interval, tableData });
}

export interface FlucytosineDoseResult {
  totalDailyMg: number;
  perDoseMg: number;
  tableData: TableData;
}

export function computeFlucytosineWeightDose(input: {
  weightKg: number;
  mgKgDay?: number;
  dosesPerDay?: number;
}): Result<FlucytosineDoseResult> {
  const weightKg = input?.weightKg;
  const mgKgDay = input?.mgKgDay ?? 100;
  const dosesPerDay = input?.dosesPerDay ?? 4;
  if (![weightKg, mgKgDay, dosesPerDay].every(Number.isFinite) || weightKg <= 0 || mgKgDay <= 0 || !Number.isInteger(dosesPerDay) || dosesPerDay < 1) {
    return { ok: false, error: "Require weightKg > 0, mgKgDay > 0, and integer dosesPerDay >= 1." };
  }
  const totalDailyMg = weightKg * mgKgDay;
  const perDoseMg = totalDailyMg / dosesPerDay;
  const tableData: TableData = {
    columns: ["Flucytosine Weight Dosing", "Value"],
    rows: [
      ["Total Daily Dose", `${totalDailyMg.toFixed(0)} mg/day`],
      ["Per-Dose Amount", `${perDoseMg.toFixed(0)} mg (${dosesPerDay}x/day)`],
    ],
  };
  return finiteOk({ ok: true, totalDailyMg, perDoseMg, tableData });
}
