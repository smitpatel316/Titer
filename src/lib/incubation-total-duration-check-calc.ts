// Batch 224: Total incubation duration from a whole cycle count and minutes per cycle, plus minutes per cycle from total duration and cycle count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeItdTotal(input: { cycleCount?: number, minutesPerCycle?: number }): Result<{ totalMinutes: number; tableData: TableData }> {
  const cycleCount = input?.cycleCount ?? 30, minutesPerCycle = input?.minutesPerCycle ?? 2;
  if (!(Number.isInteger(cycleCount) && cycleCount >= 1 && cycleCount <= 1000000 && minutesPerCycle >= 0 && minutesPerCycle <= 100000))
    return { ok: false, error: "Require a whole cycle count in [1, 1000000] and minutes per cycle in [0, 100000]." };
  const totalMinutes = cycleCount * minutesPerCycle;
  return finiteOk({ ok: true, totalMinutes, tableData: { columns: ["Incubation Total Duration", "Value"], rows: [["Total duration (min)", fmt(totalMinutes)]] } });
}
export function computeItdPerCycle(input: { totalMinutes?: number, cycleCount?: number }): Result<{ minutesPerCycle: number; tableData: TableData }> {
  const totalMinutes = input?.totalMinutes ?? 60, cycleCount = input?.cycleCount ?? 30;
  if (!(Number.isInteger(cycleCount) && cycleCount >= 1 && cycleCount <= 1000000 && totalMinutes >= 0 && totalMinutes <= 100000000000))
    return { ok: false, error: "Require a whole cycle count in [1, 1000000] and total duration in [0, 100000000000] minutes." };
  let minutesPerCycle = totalMinutes / cycleCount;
  if (minutesPerCycle > 100000 * (1 + 1e-9)) return { ok: false, error: "Implied minutes per cycle exceeds the supported maximum 100000." };
  minutesPerCycle = Math.min(minutesPerCycle, 100000);
  return finiteOk({ ok: true, minutesPerCycle, tableData: { columns: ["Incubation Total Duration", "Value"], rows: [["Minutes per cycle", fmt(minutesPerCycle)]] } });
}
