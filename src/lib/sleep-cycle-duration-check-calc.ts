// Batch 223: Sleep duration in hours from a whole cycle count and cycle length, plus cycle length from duration and cycle count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeScyDuration(input: { cycleCount?: number, cycleMinutes?: number }): Result<{ durationHours: number; tableData: TableData }> {
  const cycleCount = input?.cycleCount ?? 5, cycleMinutes = input?.cycleMinutes ?? 90;
  if (!(Number.isInteger(cycleCount) && cycleCount >= 1 && cycleCount <= 100 && cycleMinutes >= 0 && cycleMinutes <= 1000))
    return { ok: false, error: "Require a whole cycle count in [1, 100] and cycle length in [0, 1000] minutes." };
  const durationHours = cycleCount * cycleMinutes / 60;
  if (durationHours > 1000) return { ok: false, error: "Implied duration exceeds the supported maximum 1000 hours." };
  return finiteOk({ ok: true, durationHours, tableData: { columns: ["Sleep Cycle Duration", "Value"], rows: [["Duration (hours)", fmt(durationHours)]] } });
}
export function computeScyCycle(input: { durationHours?: number, cycleCount?: number }): Result<{ cycleMinutes: number; tableData: TableData }> {
  const durationHours = input?.durationHours ?? 7.5, cycleCount = input?.cycleCount ?? 5;
  if (!(durationHours >= 0 && durationHours <= 1000 && Number.isInteger(cycleCount) && cycleCount >= 1 && cycleCount <= 100))
    return { ok: false, error: "Require duration in [0, 1000] hours and a whole cycle count in [1, 100]." };
  const cycleMinutes = 60 * durationHours / cycleCount;
  if (cycleMinutes > 1000) return { ok: false, error: "Implied cycle length exceeds the supported maximum 1000 minutes." };
  return finiteOk({ ok: true, cycleMinutes, tableData: { columns: ["Sleep Cycle Duration", "Value"], rows: [["Cycle length (minutes)", fmt(cycleMinutes)]] } });
}
