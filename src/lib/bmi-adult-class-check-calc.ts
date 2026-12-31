// Batch 218: adult BMI, WHO class and healthy-weight range.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const heightOk = (cm: number) => Number.isFinite(cm) && cm >= 50 && cm <= 300;

export function computeBmiCalc(input: { weightKg?: number; heightCm?: number }): Result<{ bmi: number; classification: string; tableData: TableData }> {
  const kg = input?.weightKg ?? 70, cm = input?.heightCm ?? 175;
  if (!Number.isFinite(kg) || kg <= 0 || kg > 1000 || !heightOk(cm))
    return { ok: false, error: "Require weightKg in (0, 1000] and heightCm in [50, 300]." };
  const m = cm / 100;
  const bmi = kg / (m * m);
  const classification = bmi < 18.5 ? "Underweight (< 18.5)" : bmi < 25 ? "Healthy (18.5-24.9)" : bmi < 30 ? "Overweight (25-29.9)" : "Obese (>= 30)";
  return finiteOk({ ok: true, bmi, classification, tableData: { columns: ["Adult BMI", "Value"], rows: [["BMI (kg/m2)", bmi.toFixed(2)], ["WHO class", classification]] } });
}

export function computeBmiHealthyRange(input: { heightCm?: number }): Result<{ minKg: number; maxKg: number; tableData: TableData }> {
  const cm = input?.heightCm ?? 175;
  if (!heightOk(cm)) return { ok: false, error: "Require heightCm in [50, 300]." };
  const m = cm / 100;
  const minKg = 18.5 * m * m;
  // Class boundary is BMI < 25; a 24.9 cap left BMI 24.9-25.0
  // "Healthy" yet above the stated healthy max.
  const maxKg = 25 * m * m;
  return finiteOk({ ok: true, minKg, maxKg, tableData: { columns: ["Healthy Weight Range", "Value"], rows: [["Min (BMI 18.5, kg)", minKg.toFixed(1)], ["Max (BMI < 25, kg, exclusive)", maxKg.toFixed(1)]] } });
}
