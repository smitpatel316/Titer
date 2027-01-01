// Batch 225: Cumulative dose from dose per cycle and cycle count, plus whole cycle count from cumulative dose and dose per cycle.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeCdoCumulative(input: { dosePerCycleMg?: number, cycleCount?: number }): Result<{ cumulativeDoseMg: number; tableData: TableData }> {
  const dosePerCycleMg = input?.dosePerCycleMg ?? 75, cycleCount = input?.cycleCount ?? 6;
  if (!(dosePerCycleMg >= 0 && dosePerCycleMg <= 1000000 && Number.isInteger(cycleCount) && cycleCount >= 0 && cycleCount <= 100000 && dosePerCycleMg * cycleCount <= 1000000000))
    return { ok: false, error: "Require dose per cycle in [0, 1000000] mg, a whole cycle count in [0, 100000], and an implied cumulative dose <= 1000000000 mg." };
  const cumulativeDoseMg = dosePerCycleMg * cycleCount;
  return finiteOk({ ok: true, cumulativeDoseMg, tableData: { columns: ["Cumulative Dose", "Value"], rows: [["Cumulative dose (mg)", fmt(cumulativeDoseMg)]] } });
}
export function computeCdoCycles(input: { cumulativeDoseMg?: number, dosePerCycleMg?: number }): Result<{ cycleCount: number; tableData: TableData }> {
  const cumulativeDoseMg = input?.cumulativeDoseMg ?? 450, dosePerCycleMg = input?.dosePerCycleMg ?? 75;
  if (!(cumulativeDoseMg >= 0 && cumulativeDoseMg <= 1000000000 && dosePerCycleMg > 0 && dosePerCycleMg <= 1000000 && cumulativeDoseMg / dosePerCycleMg <= 100000 && Math.abs(cumulativeDoseMg / dosePerCycleMg - Math.round(cumulativeDoseMg / dosePerCycleMg)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(cumulativeDoseMg / dosePerCycleMg))))
    return { ok: false, error: "Require cumulative dose in [0, 1000000000] mg, dose per cycle in (0, 1000000] mg, and an implied whole cycle count <= 100000." };
  const cycleCount = Math.round(cumulativeDoseMg / dosePerCycleMg);
  return finiteOk({ ok: true, cycleCount, tableData: { columns: ["Cumulative Dose", "Value"], rows: [["Cycle count", fmt(cycleCount)]] } });
}
