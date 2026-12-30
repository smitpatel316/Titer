// Chromatin sonication cycle energy, input scaling & shearing yield (Roadmap D4-224).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SonicationCyclesResult {
  totalOnSec: number;
  totalElapsedSec: number;
  totalEnergyJ: number;
  tableData: TableData;
}

export function computeSonicationCycles(input: {
  cycles: number;
  onSec?: number;
  offSec?: number;
  powerW?: number;
}): Result<SonicationCyclesResult> {
  const cycles = input?.cycles;
  const onSec = input?.onSec ?? 30;
  const offSec = input?.offSec ?? 30;
  const powerW = input?.powerW ?? 15;
  if (!Number.isInteger(cycles) || cycles < 1 || !Number.isFinite(onSec) || onSec <= 0 ||
      !Number.isFinite(offSec) || offSec < 0 || !Number.isFinite(powerW) || powerW <= 0) {
    return { ok: false, error: "Require integer cycles >= 1, on > 0 s, off >= 0 s, power > 0 W." };
  }
  const totalOnSec = cycles * onSec;
  const totalElapsedSec = cycles * (onSec + offSec);
  const totalEnergyJ = totalOnSec * powerW;

  const tableData: TableData = {
    columns: ["Sonication Energy Budget", "Value"],
    rows: [
      ["Cycles", `${cycles} (${onSec}s ON / ${offSec}s OFF)`],
      ["Total ON / Elapsed Time", `${totalOnSec}s / ${(totalElapsedSec / 60).toFixed(2)} min`],
      ["Delivered Energy", `${totalEnergyJ.toFixed(0)} J (${powerW} W)`],
    ],
  };

  return finiteOk({ ok: true, totalOnSec, totalElapsedSec, totalEnergyJ, tableData });
}

export interface ChromatinScaleResult {
  cellsNeeded: number;
  lysisVolUl: number;
  tableData: TableData;
}

export function computeChromatinInputScale(input: {
  targetDnaUg: number;
  dnaPerMillionCellsUg?: number;
  lysisUlPerMillionCells?: number;
}): Result<ChromatinScaleResult> {
  const targetDnaUg = input?.targetDnaUg;
  const dnaPerMillionCellsUg = input?.dnaPerMillionCellsUg ?? 6;
  const lysisUlPerMillionCells = input?.lysisUlPerMillionCells ?? 100;
  if (!Number.isFinite(targetDnaUg) || targetDnaUg <= 0 || !Number.isFinite(dnaPerMillionCellsUg) ||
      dnaPerMillionCellsUg <= 0 || !Number.isFinite(lysisUlPerMillionCells) || lysisUlPerMillionCells <= 0) {
    return { ok: false, error: "Target DNA, yield per 10⁶ cells, and lysis volume must be > 0." };
  }
  const millionCells = targetDnaUg / dnaPerMillionCellsUg;
  const cellsNeeded = millionCells * 1e6;
  const lysisVolUl = millionCells * lysisUlPerMillionCells;

  const tableData: TableData = {
    columns: ["Chromatin Input Scale", "Value"],
    rows: [
      ["Target Chromatin DNA", `${targetDnaUg.toFixed(1)} µg`],
      ["Estimated Cells Needed", `${(cellsNeeded / 1e6).toFixed(2)} × 10⁶ cells`],
      ["Recommended Lysis Volume", `${lysisVolUl.toFixed(0)} µL`],
    ],
  };

  return finiteOk({ ok: true, cellsNeeded, lysisVolUl, tableData });
}

export interface ShearingYieldResult {
  totalRecoveredUg: number;
  recoveryPct: number;
  sizePass: boolean;
  tableData: TableData;
}

export function computeShearingYieldCheck(input: {
  elutedConcNgUl: number;
  elutedVolUl: number;
  inputDnaUg: number;
  modalSizeBp?: number;
}): Result<ShearingYieldResult> {
  const elutedConcNgUl = input?.elutedConcNgUl;
  const elutedVolUl = input?.elutedVolUl;
  const inputDnaUg = input?.inputDnaUg;
  const modalSizeBp = input?.modalSizeBp ?? 250;
  if ([elutedConcNgUl, elutedVolUl, inputDnaUg, modalSizeBp].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Concentration, volumes, input DNA, and modal fragment size must be > 0." };
  }
  const totalRecoveredUg = (elutedConcNgUl * elutedVolUl) / 1000;
  const recoveryPct = (totalRecoveredUg / inputDnaUg) * 100;
  const sizePass = modalSizeBp >= 150 && modalSizeBp <= 500;

  const tableData: TableData = {
    columns: ["Shearing Recovery QC", "Value"],
    rows: [
      ["Recovered DNA", `${totalRecoveredUg.toFixed(2)} µg (${recoveryPct.toFixed(1)}%)`],
      ["Modal Fragment Size", `${modalSizeBp.toFixed(0)} bp (${sizePass ? "ChIP OK 150–500" : "Out of range"})`],
    ],
  };

  return finiteOk({ ok: true, totalRecoveredUg, recoveryPct, sizePass, tableData });
}
