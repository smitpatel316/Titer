// Batch 224: Cell viability percent from whole viable and total cell counts, plus total cell count from viable cells and viability percent.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent strictly below 100 must not display as exactly 100 (sweep205).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computeCvpPercent(input: { viableCells?: number, totalCells?: number }): Result<{ percent: number; tableData: TableData }> {
  const viableCells = input?.viableCells ?? 90, totalCells = input?.totalCells ?? 100;
  if (!(Number.isInteger(viableCells) && Number.isInteger(totalCells) && viableCells >= 0 && totalCells >= 1 && viableCells <= totalCells && totalCells <= 1000000000))
    return { ok: false, error: "Require whole counts with 0 <= viable cells <= total cells <= 1000000000 and total cells >= 1." };
  const percent = 100 * viableCells / totalCells;
  return finiteOk({ ok: true, percent, tableData: { columns: ["Cell Viability Percent", "Value"], rows: [["Viability (%)", fmtBounded(percent)]] } });
}
export function computeCvpTotal(input: { viableCells?: number, percent?: number }): Result<{ totalCells: number; tableData: TableData }> {
  const viableCells = input?.viableCells ?? 90, percent = input?.percent ?? 90;
  if (!(Number.isInteger(viableCells) && viableCells >= 1 && viableCells <= 1000000000 && percent > 0 && percent <= 100 && 100 * viableCells / percent <= 1000000000 && Math.abs(100 * viableCells / percent - Math.round(100 * viableCells / percent)) < 1e-9))
    return { ok: false, error: "Require whole viable cells in [1, 1000000000], viability percent in (0, 100], and an implied whole total cell count." };
  const totalCells = 100 * viableCells / percent;
  return finiteOk({ ok: true, totalCells, tableData: { columns: ["Cell Viability Percent", "Value"], rows: [["Total cells", String(totalCells)]] } });
}
