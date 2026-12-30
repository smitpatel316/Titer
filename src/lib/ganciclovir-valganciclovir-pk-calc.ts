// Ganciclovir / Valganciclovir dosing, renal schedule & pediatric BSA (Roadmap D4-269).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface GancIvResult {
  inductionMg: number;
  maintenanceMg: number;
  tableData: TableData;
}

export function computeGancIvWeight(input: {
  weightKg: number;
  mgPerKg?: number;
}): Result<GancIvResult> {
  const weightKg = input?.weightKg;
  const mgPerKg = input?.mgPerKg ?? 5;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(mgPerKg) || mgPerKg <= 0) {
    return { ok: false, error: "Require weight > 0 kg and mg/kg > 0." };
  }
  const inductionMg = weightKg * mgPerKg;
  const maintenanceMg = weightKg * mgPerKg;
  const tableData: TableData = {
    columns: ["IV Ganciclovir Weight-Based Dose", "Value"],
    rows: [
      ["Induction (q12h)", `${inductionMg.toFixed(0)} mg`],
      ["Maintenance (q24h)", `${maintenanceMg.toFixed(0)} mg`],
    ],
  };
  return finiteOk({ ok: true, inductionMg, maintenanceMg, tableData });
}

export interface ValganRenalResult {
  inductionRegimen: string;
  maintenanceRegimen: string;
  tableData: TableData;
}

export function computeValganRenalCrcl(input: {
  crclMlMin: number;
}): Result<ValganRenalResult> {
  const crclMlMin = input?.crclMlMin;
  if (!Number.isFinite(crclMlMin) || crclMlMin < 0) {
    return { ok: false, error: "Require CrCl >= 0 mL/min." };
  }
  let inductionRegimen = "900 mg q12h";
  let maintenanceRegimen = "900 mg q24h";
  if (crclMlMin < 10) {
    inductionRegimen = "Not recommended";
    maintenanceRegimen = "Not recommended";
  } else if (crclMlMin < 25) {
    inductionRegimen = "450 mg q48h";
    maintenanceRegimen = "450 mg 2×/week";
  } else if (crclMlMin < 40) {
    inductionRegimen = "450 mg q24h";
    maintenanceRegimen = "450 mg q48h";
  } else if (crclMlMin < 60) {
    inductionRegimen = "450 mg q12h";
    maintenanceRegimen = "450 mg q24h";
  }
  const tableData: TableData = {
    columns: ["Valganciclovir Renal Schedule", "Value"],
    rows: [
      ["CrCl", `${crclMlMin.toFixed(0)} mL/min`],
      ["Induction / Maintenance", `${inductionRegimen} / ${maintenanceRegimen}`],
    ],
  };
  return finiteOk({ ok: true, inductionRegimen, maintenanceRegimen, tableData });
}

export interface ValganPedResult {
  rawDoseMg: number;
  dailyDoseMg: number;
  tableData: TableData;
}

export function computeValganPediatricBsa(input: {
  bsaM2: number;
  crclMlMin: number;
}): Result<ValganPedResult> {
  const { bsaM2, crclMlMin } = input ?? {};
  if (!Number.isFinite(bsaM2) || bsaM2 <= 0 || !Number.isFinite(crclMlMin) || crclMlMin <= 0) {
    return { ok: false, error: "Require BSA (m²) and CrCl (mL/min) strictly > 0." };
  }
  const effCrcl = Math.min(crclMlMin, 150);
  const rawDoseMg = 7 * bsaM2 * effCrcl;
  const dailyDoseMg = Math.min(900, rawDoseMg);
  const tableData: TableData = {
    columns: ["Pediatric Valganciclovir (7×BSA×CrCl)", "Value"],
    rows: [
      ["Uncapped Calculation", `${rawDoseMg.toFixed(0)} mg`],
      ["Daily Dose (cap 900 mg)", `${dailyDoseMg.toFixed(0)} mg q24h`],
    ],
  };
  return finiteOk({ ok: true, rawDoseMg, dailyDoseMg, tableData });
}
