// Batch 219: Mifflin-St Jeor basal metabolic rate, plus total daily energy expenditure from an activity factor.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBmrMifflin(input: { weightKg?: number; heightCm?: number; ageYears?: number; sexConstant?: number }): Result<{ bmrKcal: number; tableData: TableData }> {
  const weightKg = input?.weightKg ?? 70, heightCm = input?.heightCm ?? 175, ageYears = input?.ageYears ?? 30, sexConstant = input?.sexConstant ?? 5;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 1000 || !Number.isFinite(heightCm) || heightCm < 50 || heightCm > 300 || !Number.isFinite(ageYears) || ageYears < 0 || ageYears > 150 || (sexConstant !== 5 && sexConstant !== -161))
    return { ok: false, error: "Require weightKg in (0, 1000], heightCm in [50, 300], ageYears in [0, 150], sexConstant exactly 5 (male) or -161 (female)." };
  const bmrKcal = 10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexConstant;
  if (bmrKcal <= 0) return { ok: false, error: "Mifflin-St Jeor BMR is not positive for this combination; check weight/height/age." };
  return finiteOk({ ok: true, bmrKcal, tableData: { columns: ["Basal Metabolic Rate", "Value"], rows: [["BMR Mifflin-St Jeor (kcal/day)", bmrKcal.toFixed(0)]] } });
}
export function computeBmrTdee(input: { bmrKcal?: number; activityFactor?: number }): Result<{ tdeeKcal: number; tableData: TableData }> {
  const bmrKcal = input?.bmrKcal ?? 1650, activityFactor = input?.activityFactor ?? 1.55;
  if (!Number.isFinite(bmrKcal) || bmrKcal <= 0 || bmrKcal > 20000 || !Number.isFinite(activityFactor) || activityFactor < 1 || activityFactor > 3)
    return { ok: false, error: "Require bmrKcal in (0, 20000], activityFactor in [1, 3]." };
  const tdeeKcal = bmrKcal * activityFactor;
  return finiteOk({ ok: true, tdeeKcal, tableData: { columns: ["Total Daily Energy", "Value"], rows: [["TDEE (kcal/day)", tdeeKcal.toFixed(0)]] } });
}
