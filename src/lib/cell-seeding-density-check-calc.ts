// Batch 221: Cells needed from seeding density and growth area, plus density from cells seeded over an area.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCsdCells(input: { densityCellsPerCm2?: number, areaCm2?: number }): Result<{ cellsNeeded: number; wholeCellsNeeded: number; tableData: TableData }> {
  const densityCellsPerCm2 = input?.densityCellsPerCm2 ?? 20000, areaCm2 = input?.areaCm2 ?? 9.6;
  if (!Number.isFinite(densityCellsPerCm2) || densityCellsPerCm2 <= 0 || densityCellsPerCm2 > 10000000 || !Number.isFinite(areaCm2) || areaCm2 <= 0 || areaCm2 > 10000)
    return { ok: false, error: "Require densityCellsPerCm2 in (0, 10000000], areaCm2 in (0, 10000]." };
  const cellsNeeded = densityCellsPerCm2 * areaCm2;
  // Cells are whole: seeding to reach the density needs the ceiling,
  // not a fractional count rounded down in the table.
  const wholeCellsNeeded = Math.ceil(cellsNeeded - Math.max(1e-12, cellsNeeded * Number.EPSILON * 4));
  return finiteOk({ ok: true, cellsNeeded, wholeCellsNeeded, tableData: { columns: ["Cells needed", "Value"], rows: [["Cells needed (exact)", String(cellsNeeded)], ["Whole cells needed", String(wholeCellsNeeded)]] } });
}
export function computeCsdDensity(input: { cellsSeeded?: number, areaCm2?: number }): Result<{ seedingDensity: number; tableData: TableData }> {
  const cellsSeeded = input?.cellsSeeded ?? 192000, areaCm2 = input?.areaCm2 ?? 9.6;
  if (!Number.isFinite(cellsSeeded) || !Number.isInteger(cellsSeeded) || cellsSeeded < 0 || cellsSeeded > 1000000000000 || !Number.isFinite(areaCm2) || areaCm2 <= 0 || areaCm2 > 10000)
    return { ok: false, error: "Require integer cellsSeeded in [0, 1000000000000], areaCm2 in (0, 10000]." };
  const seedingDensity = cellsSeeded / areaCm2;
  return finiteOk({ ok: true, seedingDensity, tableData: { columns: ["Seeding density (cells/cm2)", "Value"], rows: [["Seeding density (cells/cm2)", String(Number(seedingDensity.toPrecision(6)))]] } });
}
