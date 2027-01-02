// Batch 227: Total sleep minutes from whole night count and minutes per night, plus whole night count from total sleep minutes and minutes per night.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeStmTotal(input: { nightCount?: number, minutesPerNight?: number }): Result<{ totalSleepMinutes: number; tableData: TableData }> {
  const nightCount = input?.nightCount ?? 7, minutesPerNight = input?.minutesPerNight ?? 480;
  if (!(Number.isInteger(nightCount) && nightCount >= 0 && nightCount <= 1000000 && minutesPerNight > 0 && minutesPerNight <= 10000 && nightCount * minutesPerNight <= 10000000000))
    return { ok: false, error: "Require a whole night count in [0, 1000000], minutes per night in (0, 10000], and an implied total sleep minutes <= 10000000000." };
  const totalSleepMinutes = nightCount * minutesPerNight;
  return finiteOk({ ok: true, totalSleepMinutes, tableData: { columns: ["Sleep Total Minutes", "Value"], rows: [["Total sleep minutes", fmt(totalSleepMinutes)]] } });
}
export function computeStmNights(input: { totalSleepMinutes?: number, minutesPerNight?: number }): Result<{ nightCount: number; tableData: TableData }> {
  const totalSleepMinutes = input?.totalSleepMinutes ?? 3360, minutesPerNight = input?.minutesPerNight ?? 480;
  if (!(totalSleepMinutes >= 0 && totalSleepMinutes <= 10000000000 && minutesPerNight > 0 && minutesPerNight <= 10000 && totalSleepMinutes / minutesPerNight <= 1000000 && isWhole(totalSleepMinutes / minutesPerNight)))
    return { ok: false, error: "Require total sleep minutes in [0, 10000000000], minutes per night in (0, 10000], and an implied whole night count <= 1000000." };
  const nightCount = Math.round(totalSleepMinutes / minutesPerNight);
  return finiteOk({ ok: true, nightCount, tableData: { columns: ["Sleep Total Minutes", "Value"], rows: [["Night count", String(nightCount)]] } });
}
