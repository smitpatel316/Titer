// Batch 226: Total calorie deficit from daily calorie deficit and whole day count, plus whole day count from total deficit and daily deficit.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeCdtTotal(input: { dailyDeficitKcal?: number, dayCount?: number }): Result<{ totalDeficitKcal: number; tableData: TableData }> {
  const dailyDeficitKcal = input?.dailyDeficitKcal ?? 500, dayCount = input?.dayCount ?? 14;
  if (!(typeof dailyDeficitKcal === "number" && dailyDeficitKcal >= 0 && dailyDeficitKcal <= 100000 && Number.isInteger(dayCount) && dayCount >= 0 && dayCount <= 10000000 && dailyDeficitKcal * dayCount <= 1000000000000))
    return { ok: false, error: "Require daily calorie deficit in [0, 100000] kcal/day, a whole day count in [0, 10000000], and an implied total deficit <= 1000000000000 kcal." };
  const totalDeficitKcal = dailyDeficitKcal * dayCount;
  return finiteOk({ ok: true, totalDeficitKcal, tableData: { columns: ["Calorie Deficit Total", "Value"], rows: [["Total calorie deficit (kcal)", fmt(totalDeficitKcal)]] } });
}
export function computeCdtDays(input: { totalDeficitKcal?: number, dailyDeficitKcal?: number }): Result<{ dayCount: number; tableData: TableData }> {
  const totalDeficitKcal = input?.totalDeficitKcal ?? 7000, dailyDeficitKcal = input?.dailyDeficitKcal ?? 500;
  if (!(totalDeficitKcal >= 0 && totalDeficitKcal <= 1000000000000 && dailyDeficitKcal > 0 && dailyDeficitKcal <= 100000 && totalDeficitKcal / dailyDeficitKcal <= 10000000 && isWhole(totalDeficitKcal / dailyDeficitKcal)))
    return { ok: false, error: "Require total calorie deficit in [0, 1000000000000] kcal, daily calorie deficit in (0, 100000] kcal/day, and an implied whole day count <= 10000000." };
  const dayCount = Math.round(totalDeficitKcal / dailyDeficitKcal);
  return finiteOk({ ok: true, dayCount, tableData: { columns: ["Calorie Deficit Total", "Value"], rows: [["Day count", String(dayCount)]] } });
}
