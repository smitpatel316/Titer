// Pulsed-field gel electrophoresis (PFGE) switch time, plug cells & gradient calc (Roadmap D4-238).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PfgeSwitchResult {
  initialSwitchSec: number;
  finalSwitchSec: number;
  tableData: TableData;
}

export function computePfgeSwitchTime(input: {
  minSizeKb: number;
  maxSizeKb: number;
}): Result<PfgeSwitchResult> {
  const { minSizeKb, maxSizeKb } = input ?? {};
  if (!Number.isFinite(minSizeKb) || !Number.isFinite(maxSizeKb) || minSizeKb <= 0 || maxSizeKb <= minSizeKb) {
    return { ok: false, error: "Require 0 < min size < max size (kb)." };
  }
  // Standard CHEF empirical scaling (~0.055 s/kb at 6 V/cm, 120 deg, 14 C)
  const initialSwitchSec = 0.055 * minSizeKb;
  const finalSwitchSec = 0.055 * maxSizeKb;
  if (!Number.isFinite(initialSwitchSec) || !Number.isFinite(finalSwitchSec)) {
    return { ok: false, error: "Size window is too extreme to represent switch times (overflow)." };
  }

  const tableData: TableData = {
    columns: ["PFGE CHEF Switch Ramp", "Value"],
    rows: [
      ["Size Window", `${minSizeKb}–${maxSizeKb} kb`],
      ["Initial Switch Time", `${initialSwitchSec.toFixed(2)} s`],
      ["Final Switch Time", `${finalSwitchSec.toFixed(2)} s`],
    ],
  };

  return finiteOk({ ok: true, initialSwitchSec, finalSwitchSec, tableData });
}

export interface PfgePlugResult {
  totalCells: number;
  cellSuspUl: number;
  agaroseUl: number;
  tableData: TableData;
}

export function computePfgeAgarosePlugCells(input: {
  plugVolUl?: number;
  targetCellsPerPlug?: number;
  stockConcCellsMl: number;
}): Result<PfgePlugResult> {
  const plugVolUl = input?.plugVolUl ?? 100;
  const targetCellsPerPlug = input?.targetCellsPerPlug ?? 1e8;
  const stockConcCellsMl = input?.stockConcCellsMl;
  if (
    !Number.isFinite(plugVolUl) || plugVolUl <= 0 ||
    !Number.isFinite(targetCellsPerPlug) || targetCellsPerPlug <= 0 ||
    !Number.isFinite(stockConcCellsMl) || stockConcCellsMl <= 0
  ) {
    return { ok: false, error: "Require plug volume, target cells, and stock concentration > 0." };
  }
  // 1:1 mix of cell suspension and 2% low-melt agarose -> final 1% agarose plug
  const cellSuspUl = plugVolUl / 2;
  const agaroseUl = plugVolUl / 2;
  const totalCells = targetCellsPerPlug;
  const requiredStockUl = (totalCells / stockConcCellsMl) * 1000;
  if (!Number.isFinite(requiredStockUl) || !Number.isFinite(cellSuspUl)) {
    return { ok: false, error: "Inputs are too extreme to represent the plug setup (overflow)." };
  }
  if (requiredStockUl > cellSuspUl * 20) {
    return { ok: false, error: "Cell stock too dilute; pellet and resuspend before embedding." };
  }

  const tableData: TableData = {
    columns: ["PFGE Agarose Plug Setup", "Value"],
    rows: [
      ["Cell Suspension (in plug)", `${cellSuspUl.toFixed(1)} µL`],
      ["2% Low-Melt Agarose", `${agaroseUl.toFixed(1)} µL`],
      ["Equivalent Stock Volume", `${requiredStockUl.toFixed(1)} µL`],
      ...(requiredStockUl > cellSuspUl
        ? [["Preparation", `Pellet ${requiredStockUl.toFixed(1)} µL of stock and resuspend in ${cellSuspUl.toFixed(1)} µL before mixing`] as [string, string]]
        : []),
    ],
  };

  return finiteOk({ ok: true, totalCells, cellSuspUl, agaroseUl, tableData });
}

export interface PfgeFieldResult {
  voltageV: number;
  gradientVCm: number;
  tableData: TableData;
}

export function computePfgeFieldGradient(input: {
  targetGradientVCm: number;
  electrodeGapCm?: number;
}): Result<PfgeFieldResult> {
  const targetGradientVCm = input?.targetGradientVCm;
  const electrodeGapCm = input?.electrodeGapCm ?? 30;
  if (
    !Number.isFinite(targetGradientVCm) || targetGradientVCm <= 0 || targetGradientVCm > 15 ||
    !Number.isFinite(electrodeGapCm) || electrodeGapCm <= 0
  ) {
    return { ok: false, error: "Require gradient in (0, 15] V/cm and electrode gap > 0 cm." };
  }
  const voltageV = targetGradientVCm * electrodeGapCm;
  if (!Number.isFinite(voltageV)) {
    return { ok: false, error: "Electrode gap is too extreme to represent the voltage (overflow)." };
  }

  const tableData: TableData = {
    columns: ["PFGE Electric Field Gradient", "Value"],
    rows: [
      ["Target Gradient", `${targetGradientVCm.toFixed(2)} V/cm`],
      ["Electrode Gap", `${electrodeGapCm.toFixed(1)} cm`],
      ["Power Supply Setting", `${voltageV.toFixed(0)} V`],
    ],
  };

  return finiteOk({ ok: true, voltageV, gradientVCm: targetGradientVCm, tableData });
}
