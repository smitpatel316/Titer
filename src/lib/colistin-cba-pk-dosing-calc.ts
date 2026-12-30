// Colistin (CMS/CBA) PK dosing & MU-to-CBA conversion (Roadmap D4-271).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ColistinLoadResult {
  rawLoadMg: number;
  loadCbaMg: number;
  tableData: TableData;
}

export function computeColistinLoadCba(input: {
  weightKg: number;
  cssAvgMgL?: number;
}): Result<ColistinLoadResult> {
  const weightKg = input?.weightKg;
  const cssAvgMgL = input?.cssAvgMgL ?? 2.0;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(cssAvgMgL) || cssAvgMgL <= 0) {
    return { ok: false, error: "Require weight > 0 kg and target Css,avg > 0 mg/L." };
  }
  const rawLoadMg = cssAvgMgL * 2.0 * weightKg;
  const loadCbaMg = Math.min(300, rawLoadMg);
  const tableData: TableData = {
    columns: ["Colistin Loading Dose (CBA)", "Value"],
    rows: [
      ["Uncapped (Css×2×Wt)", `${rawLoadMg.toFixed(1)} mg CBA`],
      ["Recommended Load (cap 300 mg)", `${loadCbaMg.toFixed(1)} mg CBA`],
    ],
  };
  return finiteOk({ ok: true, rawLoadMg, loadCbaMg, tableData });
}

export interface ColistinMaintResult {
  rawDailyCbaMg: number;
  dailyCbaMg: number;
  q12hCbaMg: number;
  tableData: TableData;
}

export function computeColistinMaintCrcl(input: {
  crclMlMin: number;
  cssAvgMgL?: number;
}): Result<ColistinMaintResult> {
  const crclMlMin = input?.crclMlMin;
  const cssAvgMgL = input?.cssAvgMgL ?? 2.0;
  if (!Number.isFinite(crclMlMin) || crclMlMin < 0 || !Number.isFinite(cssAvgMgL) || cssAvgMgL <= 0) {
    return { ok: false, error: "Require CrCl >= 0 mL/min and target Css,avg > 0 mg/L." };
  }
  const rawDailyCbaMg = cssAvgMgL * (1.5 * crclMlMin + 30);
  // sweep196: cap at the consensus maximum 360 mg CBA/day; the raw
  // formula is unbounded in CrCl/Css (e.g. CrCl 300 -> 960 mg/day).
  const dailyCbaMg = Math.min(360, rawDailyCbaMg);
  const q12hCbaMg = dailyCbaMg / 2;
  const tableData: TableData = {
    columns: ["Colistin Daily Maintenance (CBA)", "Value"],
    rows: [
      ["Uncapped Formula Dose", `${rawDailyCbaMg.toFixed(1)} mg CBA/day`],
      ["Total Daily Dose (cap 360)", `${dailyCbaMg.toFixed(1)} mg CBA/day`],
      ["Split q12h Dose", `${q12hCbaMg.toFixed(1)} mg CBA q12h`],
    ],
  };
  return finiteOk({ ok: true, rawDailyCbaMg, dailyCbaMg, q12hCbaMg, tableData });
}

export interface ColistinMuResult {
  cbaMg: number;
  cmsMg: number;
  tableData: TableData;
}

export function computeColistinMuConvert(input: {
  millionUnits: number;
}): Result<ColistinMuResult> {
  const millionUnits = input?.millionUnits;
  if (!Number.isFinite(millionUnits) || millionUnits <= 0) {
    return { ok: false, error: "Require million units (MU) > 0." };
  }
  const cbaMg = millionUnits * 33;
  const cmsMg = millionUnits * 80;
  const tableData: TableData = {
    columns: ["Colistin Unit Conversion", "Value"],
    rows: [
      ["Input (CMS)", `${millionUnits.toFixed(2)} MU`],
      ["Equivalent CBA (×33)", `${cbaMg.toFixed(1)} mg CBA`],
      ["Equivalent CMS (×80)", `${cmsMg.toFixed(1)} mg CMS`],
    ],
  };
  return finiteOk({ ok: true, cbaMg, cmsMg, tableData });
}
