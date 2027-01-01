// Batch 223: Protein grams from total calories and protein percent at 4 kcal/g, plus protein percent from grams and total calories.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent/proportion strictly below its cap must not display as
// exactly the cap (100 / 1) at 6 sig figs; keep enough digits (sweep204 odds).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computePcgGrams(input: { totalCaloriesKcal?: number, proteinPercent?: number }): Result<{ proteinGrams: number; tableData: TableData }> {
  const totalCaloriesKcal = input?.totalCaloriesKcal ?? 2000, proteinPercent = input?.proteinPercent ?? 20;
  if (!(totalCaloriesKcal >= 0 && totalCaloriesKcal <= 100000 && proteinPercent >= 0 && proteinPercent <= 100))
    return { ok: false, error: "Require total calories in [0, 100000] kcal and protein percent in [0, 100]." };
  const proteinGrams = totalCaloriesKcal * proteinPercent / 400;
  if (proteinGrams > 10000) return { ok: false, error: "Implied protein exceeds the supported maximum 10000 g." };
  return finiteOk({ ok: true, proteinGrams, tableData: { columns: ["Protein Calorie Grams", "Value"], rows: [["Protein (g)", fmt(proteinGrams)]] } });
}
export function computePcgPercent(input: { proteinGrams?: number, totalCaloriesKcal?: number }): Result<{ proteinPercent: number; tableData: TableData }> {
  const proteinGrams = input?.proteinGrams ?? 100, totalCaloriesKcal = input?.totalCaloriesKcal ?? 2000;
  if (!(proteinGrams >= 0 && proteinGrams <= 10000 && totalCaloriesKcal > 0 && totalCaloriesKcal <= 100000 && 4 * proteinGrams <= totalCaloriesKcal))
    return { ok: false, error: "Require protein in [0, 10000] g, total calories in (0, 100000] kcal, and protein calories not exceeding total." };
  const proteinPercent = 400 * proteinGrams / totalCaloriesKcal;
  return finiteOk({ ok: true, proteinPercent, tableData: { columns: ["Protein Calorie Grams", "Value"], rows: [["Protein (%)", fmtBounded(proteinPercent)]] } });
}
