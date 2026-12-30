// Single-cell droplet Poisson multiplet rate, loading & read budget (Roadmap D4-248).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ScMultipletResult {
  lambda: number;
  occupiedPct: number;
  multipletRatePct: number;
  tableData: TableData;
}

export function computeScMultipletRate(input: {
  cellsLoaded: number;
  nDroplets?: number;
}): Result<ScMultipletResult> {
  const cellsLoaded = input?.cellsLoaded;
  const nDroplets = input?.nDroplets ?? 100000;
  if (!Number.isFinite(cellsLoaded) || !Number.isFinite(nDroplets) || cellsLoaded <= 0 || nDroplets <= 0 || !Number.isInteger(cellsLoaded) || !Number.isInteger(nDroplets)) {
    return { ok: false, error: "Require integer cells loaded and droplet count strictly > 0." };
  }
  const lambda = cellsLoaded / nDroplets;
  const p0 = Math.exp(-lambda);
  const p1 = lambda * p0;
  const occupied = 1 - p0;
  const multipletRatePct = occupied > 1e-12 ? ((occupied - p1) / occupied) * 100 : 0;

  const tableData: TableData = {
    columns: ["scRNA Poisson Multiplet Rate", "Value"],
    rows: [
      ["Mean Cells / Droplet (λ)", lambda.toFixed(4)],
      ["Occupied Droplets (%)", `${(occupied * 100).toFixed(2)}%`],
      ["Multiplet Rate (among occupied)", `${multipletRatePct.toFixed(2)}%`],
    ],
  };

  return finiteOk({ ok: true, lambda, occupiedPct: occupied * 100, multipletRatePct, tableData });
}

export interface ScLoadResult {
  cellsToLoad: number;
  stockVolUl: number;
  tableData: TableData;
}

export function computeScTargetLoadCells(input: {
  targetRecovered: number;
  captureEfficiency?: number;
  stockConcPerUl: number;
}): Result<ScLoadResult> {
  const targetRecovered = input?.targetRecovered;
  const eff = input?.captureEfficiency ?? 0.6;
  const stockConcPerUl = input?.stockConcPerUl;
  if (
    !Number.isFinite(targetRecovered) || targetRecovered <= 0 || !Number.isInteger(targetRecovered) ||
    !Number.isFinite(eff) || eff <= 0 || eff > 1 ||
    !Number.isFinite(stockConcPerUl) || stockConcPerUl <= 0
  ) {
    return { ok: false, error: "Require target cells > 0, capture efficiency in (0, 1], stock > 0 cells/µL." };
  }
  // Sweep195: volume must match the whole-cell count actually displayed.
  // Sweep196 (CodeRabbit): 21/0.7 = 30.000000000000004 in floating point;
  // shave a relative 1e-12 before ceil so exact quotients stay exact
  // while genuine fractions (>>1e-12 relative above an integer) round up.
  const quotient = targetRecovered / eff;
  const cellsToLoad = Math.ceil(quotient * (1 - 1e-12));
  const stockVolUl = cellsToLoad / stockConcPerUl;

  const tableData: TableData = {
    columns: ["scRNA Target Cell Loading", "Value"],
    rows: [
      [`Cells to Load (eff=${(eff * 100).toFixed(0)}%)`, cellsToLoad.toLocaleString()],
      ["Cell Suspension Volume", `${stockVolUl.toFixed(2)} µL`],
    ],
  };

  return finiteOk({ ok: true, cellsToLoad, stockVolUl, tableData });
}

export interface ScBudgetResult {
  totalReadsM: number;
  lanesNeeded: number;
  tableData: TableData;
}

export function computeScSequencingReadsBudget(input: {
  nCells: number;
  readsPerCell?: number;
  laneReadsM?: number;
}): Result<ScBudgetResult> {
  const nCells = input?.nCells;
  const readsPerCell = input?.readsPerCell ?? 30000;
  const laneReadsM = input?.laneReadsM ?? 400;
  if (
    !Number.isFinite(nCells) || nCells <= 0 || !Number.isInteger(nCells) ||
    !Number.isFinite(readsPerCell) || readsPerCell <= 0 ||
    !Number.isFinite(laneReadsM) || laneReadsM <= 0
  ) {
    return { ok: false, error: "Require cells, reads/cell, and lane capacity > 0." };
  }
  const totalReadsM = (nCells * readsPerCell) / 1e6;
  const lanesNeeded = totalReadsM / laneReadsM;

  const tableData: TableData = {
    columns: ["scRNA Sequencing Read Budget", "Value"],
    rows: [
      ["Total Reads Required", `${totalReadsM.toFixed(1)} M`],
      [`Flow-Cell Lanes (${laneReadsM} M/lane)`, lanesNeeded.toFixed(2)],
    ],
  };

  return finiteOk({ ok: true, totalReadsM, lanesNeeded, tableData });
}
