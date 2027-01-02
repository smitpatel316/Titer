// Batch 227: Whole dose count from course duration and dose interval, plus course duration from dose count and dose interval.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeDicCount(input: { courseDurationHours?: number, doseIntervalHours?: number }): Result<{ doseCount: number; tableData: TableData }> {
  const courseDurationHours = input?.courseDurationHours ?? 72, doseIntervalHours = input?.doseIntervalHours ?? 8;
  if (!(courseDurationHours >= 0 && courseDurationHours <= 1000000000 && doseIntervalHours > 0 && doseIntervalHours <= 100000 && courseDurationHours / doseIntervalHours <= 10000000 && isWhole(courseDurationHours / doseIntervalHours)))
    return { ok: false, error: "Require course duration in [0, 1000000000] hours, dose interval in (0, 100000] hours, and an implied whole dose count <= 10000000." };
  const doseCount = Math.round(courseDurationHours / doseIntervalHours);
  return finiteOk({ ok: true, doseCount, tableData: { columns: ["Dose Interval Count", "Value"], rows: [["Dose count", String(doseCount)]] } });
}
export function computeDicCourse(input: { doseCount?: number, doseIntervalHours?: number }): Result<{ courseDurationHours: number; tableData: TableData }> {
  const doseCount = input?.doseCount ?? 9, doseIntervalHours = input?.doseIntervalHours ?? 8;
  if (!(Number.isInteger(doseCount) && doseCount >= 0 && doseCount <= 10000000 && doseIntervalHours > 0 && doseIntervalHours <= 100000 && doseCount * doseIntervalHours <= 1000000000))
    return { ok: false, error: "Require a whole dose count in [0, 10000000], dose interval in (0, 100000] hours, and an implied course duration <= 1000000000 hours." };
  const courseDurationHours = doseCount * doseIntervalHours;
  return finiteOk({ ok: true, courseDurationHours, tableData: { columns: ["Dose Interval Count", "Value"], rows: [["Course duration (hours)", fmt(courseDurationHours)]] } });
}
