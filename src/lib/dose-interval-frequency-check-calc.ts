// Batch 222: Exact doses per day from a dosing interval in hours (24 / interval), plus interval from doses per day. Exact quotients, not a schedule.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeDifPerDay(input: { intervalHours?: number }): Result<{ dosesPerDay: number; tableData: TableData }> {
  const intervalHours = input?.intervalHours ?? 8;
  if (!(intervalHours > 0 && intervalHours <= 168))
    return { ok: false, error: "Require intervalHours in (0, 168]." };
  const dosesPerDay = 24 / intervalHours;
  if (dosesPerDay > 96) return { ok: false, error: "Implied doses per day exceeds the supported maximum 96." };
  return finiteOk({ ok: true, dosesPerDay, tableData: { columns: ["Dose Interval Frequency", "Value"], rows: [["Doses per day (exact)", fmt(dosesPerDay)]] } });
}
export function computeDifInterval(input: { dosesPerDay?: number }): Result<{ intervalHours: number; tableData: TableData }> {
  const dosesPerDay = input?.dosesPerDay ?? 3;
  if (!(dosesPerDay > 0 && dosesPerDay <= 96))
    return { ok: false, error: "Require dosesPerDay in (0, 96]." };
  const intervalHours = 24 / dosesPerDay;
  if (intervalHours > 168) return { ok: false, error: "Implied interval exceeds the supported maximum 168 h." };
  return finiteOk({ ok: true, intervalHours, tableData: { columns: ["Dose Interval Frequency", "Value"], rows: [["Interval (h)", fmt(intervalHours)]] } });
}
