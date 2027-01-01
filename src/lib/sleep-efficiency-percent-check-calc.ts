// Batch 224: Sleep efficiency percent from whole minutes asleep and in bed, plus time in bed from minutes asleep and efficiency percent.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeSepPercent(input: { minutesAsleep?: number, minutesInBed?: number }): Result<{ percent: number; tableData: TableData }> {
  const minutesAsleep = input?.minutesAsleep ?? 420, minutesInBed = input?.minutesInBed ?? 480;
  if (!(Number.isInteger(minutesAsleep) && Number.isInteger(minutesInBed) && minutesAsleep >= 0 && minutesInBed >= 1 && minutesAsleep <= minutesInBed && minutesInBed <= 100000))
    return { ok: false, error: "Require whole minutes with 0 <= minutes asleep <= minutes in bed <= 100000 and minutes in bed >= 1." };
  const percent = 100 * minutesAsleep / minutesInBed;
  return finiteOk({ ok: true, percent, tableData: { columns: ["Sleep Efficiency Percent", "Value"], rows: [["Sleep efficiency (%)", fmt(percent)]] } });
}
export function computeSepInBed(input: { minutesAsleep?: number, percent?: number }): Result<{ minutesInBed: number; tableData: TableData }> {
  const minutesAsleep = input?.minutesAsleep ?? 420, percent = input?.percent ?? 87.5;
  if (!(Number.isInteger(minutesAsleep) && minutesAsleep >= 1 && minutesAsleep <= 100000 && percent > 0 && percent <= 100 && 100 * minutesAsleep / percent <= 100000 && Math.abs(100 * minutesAsleep / percent - Math.round(100 * minutesAsleep / percent)) < 1e-9))
    return { ok: false, error: "Require whole minutes asleep in [1, 100000], sleep efficiency percent in (0, 100], and an implied whole time in bed." };
  const minutesInBed = Math.round(100 * minutesAsleep / percent);
  return finiteOk({ ok: true, minutesInBed, tableData: { columns: ["Sleep Efficiency Percent", "Value"], rows: [["Time in bed (min)", String(minutesInBed)]] } });
}
