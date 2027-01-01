// Batch 226: Whole medication course days from total tablet count and tablets per day, plus total tablet count from course days and tablets per day.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeMcdDays(input: { totalTabletCount?: number, tabletsPerDay?: number }): Result<{ courseDays: number; tableData: TableData }> {
  const totalTabletCount = input?.totalTabletCount ?? 84, tabletsPerDay = input?.tabletsPerDay ?? 2;
  if (!(Number.isInteger(totalTabletCount) && totalTabletCount >= 0 && totalTabletCount <= 10000000 && Number.isInteger(tabletsPerDay) && tabletsPerDay >= 1 && tabletsPerDay <= 100000 && totalTabletCount / tabletsPerDay <= 10000000 && isWhole(totalTabletCount / tabletsPerDay)))
    return { ok: false, error: "Require a whole total tablet count in [0, 10000000], a whole tablets-per-day count in [1, 100000], and an implied whole course length <= 10000000 days." };
  const courseDays = Math.round(totalTabletCount / tabletsPerDay);
  return finiteOk({ ok: true, courseDays, tableData: { columns: ["Medication Course Days", "Value"], rows: [["Course days", String(courseDays)]] } });
}
export function computeMcdTablets(input: { courseDays?: number, tabletsPerDay?: number }): Result<{ totalTabletCount: number; tableData: TableData }> {
  const courseDays = input?.courseDays ?? 42, tabletsPerDay = input?.tabletsPerDay ?? 2;
  if (!(Number.isInteger(courseDays) && courseDays >= 0 && courseDays <= 10000000 && Number.isInteger(tabletsPerDay) && tabletsPerDay >= 1 && tabletsPerDay <= 100000 && courseDays * tabletsPerDay <= 10000000))
    return { ok: false, error: "Require whole course days in [0, 10000000], a whole tablets-per-day count in [1, 100000], and an implied total tablet count <= 10000000." };
  const totalTabletCount = courseDays * tabletsPerDay;
  return finiteOk({ ok: true, totalTabletCount, tableData: { columns: ["Medication Course Days", "Value"], rows: [["Total tablet count", String(totalTabletCount)]] } });
}
