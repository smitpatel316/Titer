// Batch 226: Slope from rise and run, plus rise from slope and run.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeSrrSlope(input: { riseValue?: number, runValue?: number }): Result<{ slopeValue: number; tableData: TableData }> {
  const riseValue = input?.riseValue ?? 6, runValue = input?.runValue ?? 3;
  if (!(Math.abs(riseValue) <= 1000000000000 && runValue !== 0 && Math.abs(runValue) <= 1000000000000 && Math.abs(riseValue / runValue) <= 1000000000000))
    return { ok: false, error: "Require rise in [-1000000000000, 1000000000000], a nonzero run in [-1000000000000, 1000000000000], and an implied slope in [-1000000000000, 1000000000000]." };
  const slopeValue = riseValue / runValue;
  return finiteOk({ ok: true, slopeValue, tableData: { columns: ["Slope from Rise and Run", "Value"], rows: [["Slope", fmt(slopeValue)]] } });
}
export function computeSrrRise(input: { slopeValue?: number, runValue?: number }): Result<{ riseValue: number; tableData: TableData }> {
  const slopeValue = input?.slopeValue ?? 2, runValue = input?.runValue ?? 3;
  if (!(Math.abs(slopeValue) <= 1000000000000 && runValue !== 0 && Math.abs(runValue) <= 1000000000000 && Math.abs(slopeValue * runValue) <= 1000000000000))
    return { ok: false, error: "Require slope in [-1000000000000, 1000000000000], a nonzero run in [-1000000000000, 1000000000000], and an implied rise in [-1000000000000, 1000000000000]." };
  const riseValue = slopeValue * runValue;
  return finiteOk({ ok: true, riseValue, tableData: { columns: ["Slope from Rise and Run", "Value"], rows: [["Rise (y change)", fmt(riseValue)]] } });
}
