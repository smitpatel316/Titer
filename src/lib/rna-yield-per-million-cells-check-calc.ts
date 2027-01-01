// Batch 223: RNA yield per million cells from total RNA and cell count, plus total RNA from yield and cell count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeRypYield(input: { totalRnaUg?: number, cellCountMillion?: number }): Result<{ yieldUgPerMillionCells: number; tableData: TableData }> {
  const totalRnaUg = input?.totalRnaUg ?? 30, cellCountMillion = input?.cellCountMillion ?? 5;
  if (!(totalRnaUg >= 0 && totalRnaUg <= 1000000 && cellCountMillion > 0 && cellCountMillion <= 1000000000))
    return { ok: false, error: "Require total RNA in [0, 1000000] ug and cell count in (0, 1000000000] millions." };
  const yieldUgPerMillionCells = totalRnaUg / cellCountMillion;
  if (yieldUgPerMillionCells > 1000000) return { ok: false, error: "Implied yield exceeds the supported maximum 1000000 ug/million cells." };
  return finiteOk({ ok: true, yieldUgPerMillionCells, tableData: { columns: ["RNA Yield per Million Cells", "Value"], rows: [["Yield (ug/million cells)", fmt(yieldUgPerMillionCells)]] } });
}
export function computeRypTotal(input: { yieldUgPerMillionCells?: number, cellCountMillion?: number }): Result<{ totalRnaUg: number; tableData: TableData }> {
  const yieldUgPerMillionCells = input?.yieldUgPerMillionCells ?? 6, cellCountMillion = input?.cellCountMillion ?? 5;
  if (!(yieldUgPerMillionCells >= 0 && yieldUgPerMillionCells <= 1000000 && cellCountMillion > 0 && cellCountMillion <= 1000000000))
    return { ok: false, error: "Require yield in [0, 1000000] ug/million cells and cell count in (0, 1000000000] millions." };
  const totalRnaUg = yieldUgPerMillionCells * cellCountMillion;
  if (totalRnaUg > 1000000) return { ok: false, error: "Implied total RNA exceeds the supported maximum 1000000 ug." };
  return finiteOk({ ok: true, totalRnaUg, tableData: { columns: ["RNA Yield per Million Cells", "Value"], rows: [["Total RNA (ug)", fmt(totalRnaUg)]] } });
}
