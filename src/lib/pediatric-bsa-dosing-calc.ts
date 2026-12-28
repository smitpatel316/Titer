// Pediatric BSA Oncology Dosing, Calvert Carboplatin & Maturation Scaling (Roadmap D4-129).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BsaOncologyResult {
  bsaMostellerM2: number;
  bsaDuboisM2: number;
  doseMg: number;
  tableData: TableData;
}

export function computeBsaOncologyDose(input: {
  heightCm: number;
  weightKg: number;
  doseMgM2: number;
}): Result<BsaOncologyResult> {
  const { heightCm, weightKg, doseMgM2 } = input ?? {};
  if ([heightCm, weightKg, doseMgM2].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Height, weight, and dose/m² must be positive finite numbers." };
  }
  const bsaMostellerM2 = Math.sqrt((heightCm * weightKg) / 3600);
  const bsaDuboisM2 = 0.007184 * Math.pow(heightCm, 0.725) * Math.pow(weightKg, 0.425);
  const doseMg = bsaMostellerM2 * doseMgM2;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["BSA Mosteller (m²)", bsaMostellerM2.toFixed(3)],
      ["BSA DuBois (m²)", bsaDuboisM2.toFixed(3)],
      ["Total dose (mg, Mosteller)", doseMg.toFixed(1)],
    ],
  };
  return { ok: true, bsaMostellerM2, bsaDuboisM2, doseMg, tableData };
}

export interface CalvertResult {
  cappedGfr: number;
  carboplatinDoseMg: number;
  tableData: TableData;
}

export function computeCalvertCarboplatin(input: {
  targetAuc: number;
  gfrMlMin: number;
  maxGfrCap?: number;
}): Result<CalvertResult> {
  const { targetAuc, gfrMlMin } = input ?? {};
  const maxGfrCap = input?.maxGfrCap ?? 125;
  if ([targetAuc, gfrMlMin, maxGfrCap].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Target AUC, GFR, and cap must be positive finite numbers." };
  }
  const cappedGfr = Math.min(gfrMlMin, maxGfrCap);
  const carboplatinDoseMg = targetAuc * (cappedGfr + 25);
  const tableData: TableData = {
    columns: ["Calvert Parameter", "Value"],
    rows: [
      ["Effective GFR (capped)", `${cappedGfr.toFixed(1)} mL/min`],
      ["Target AUC", `${targetAuc.toFixed(1)} mg·min/mL`],
      ["Carboplatin dose (mg)", carboplatinDoseMg.toFixed(1)],
    ],
  };
  return { ok: true, cappedGfr, carboplatinDoseMg, tableData };
}

export interface PediatricMaturationResult {
  allometricCl: number;
  maturationFactor: number;
  predictedCl: number;
  tableData: TableData;
}

export function computePediatricMaturation(input: {
  adultCl: number;
  childWeightKg: number;
  pmaWeeks: number;
  tm50Weeks?: number;
  hill?: number;
}): Result<PediatricMaturationResult> {
  const { adultCl, childWeightKg, pmaWeeks } = input ?? {};
  const tm50 = input?.tm50Weeks ?? 47.7;
  const hill = input?.hill ?? 3.4;
  if ([adultCl, childWeightKg, pmaWeeks, tm50, hill].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All pediatric maturation inputs must be positive finite numbers." };
  }
  const allometricCl = adultCl * Math.pow(childWeightKg / 70, 0.75);
  const maturationFactor = Math.pow(pmaWeeks, hill) / (Math.pow(pmaWeeks, hill) + Math.pow(tm50, hill));
  const predictedCl = allometricCl * maturationFactor;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Allometric CL (70 kg ref)", allometricCl.toFixed(3)],
      ["Maturation factor MF", maturationFactor.toFixed(3)],
      ["Predicted pediatric CL", predictedCl.toFixed(3)],
    ],
  };
  return { ok: true, allometricCl, maturationFactor, predictedCl, tableData };
}
