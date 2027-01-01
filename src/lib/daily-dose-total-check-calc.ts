// Batch 222: Total daily dose from dose per administration and whole administrations per day, plus dose per administration from a daily total.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeDdaTotal(input: { doseMgPerAdministration?: number, administrationsPerDay?: number }): Result<{ totalDailyMg: number; tableData: TableData }> {
  const doseMgPerAdministration = input?.doseMgPerAdministration ?? 250, administrationsPerDay = input?.administrationsPerDay ?? 3;
  if (!(doseMgPerAdministration >= 0 && doseMgPerAdministration <= 1000000 && Number.isInteger(administrationsPerDay) && administrationsPerDay >= 1 && administrationsPerDay <= 96))
    return { ok: false, error: "Require doseMgPerAdministration in [0, 1000000] and administrationsPerDay an integer in [1, 96]." };
  const totalDailyMg = doseMgPerAdministration * administrationsPerDay;
  return finiteOk({ ok: true, totalDailyMg, tableData: { columns: ["Daily Dose Total", "Value"], rows: [["Total daily dose (mg/day)", fmt(totalDailyMg)]] } });
}
export function computeDdaPerDose(input: { totalDailyMg?: number, administrationsPerDay?: number }): Result<{ doseMgPerAdministration: number; tableData: TableData }> {
  const totalDailyMg = input?.totalDailyMg ?? 750, administrationsPerDay = input?.administrationsPerDay ?? 3;
  if (!(totalDailyMg >= 0 && totalDailyMg <= 100000000 && Number.isInteger(administrationsPerDay) && administrationsPerDay >= 1 && administrationsPerDay <= 96))
    return { ok: false, error: "Require totalDailyMg in [0, 100000000] and administrationsPerDay an integer in [1, 96]." };
  const doseMgPerAdministration = totalDailyMg / administrationsPerDay;
  if (doseMgPerAdministration > 1000000) return { ok: false, error: "Implied dose per administration exceeds the supported maximum 1000000 mg." };
  return finiteOk({ ok: true, doseMgPerAdministration, tableData: { columns: ["Daily Dose Total", "Value"], rows: [["Dose per administration (mg)", fmt(doseMgPerAdministration)]] } });
}
