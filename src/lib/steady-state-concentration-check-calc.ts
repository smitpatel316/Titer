// Batch 221: Average steady-state concentration from dose rate and clearance, plus dose rate for a target Css.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSscCss(input: { doseRateMgPerHour?: number, clearanceLPerHour?: number }): Result<{ cssMgPerL: number; tableData: TableData }> {
  const doseRateMgPerHour = input?.doseRateMgPerHour ?? 10, clearanceLPerHour = input?.clearanceLPerHour ?? 5;
  if (!Number.isFinite(doseRateMgPerHour) || doseRateMgPerHour < 0 || doseRateMgPerHour > 1000000000 || !Number.isFinite(clearanceLPerHour) || clearanceLPerHour <= 0 || clearanceLPerHour > 1000000000)
    return { ok: false, error: "Require doseRateMgPerHour in [0, 1000000000], clearanceLPerHour in (0, 1000000000]." };
  const cssMgPerL = doseRateMgPerHour / clearanceLPerHour;
  return finiteOk({ ok: true, cssMgPerL, tableData: { columns: ["Css (mg/L)", "Value"], rows: [["Css (mg/L)", String(Number(cssMgPerL.toPrecision(6)))]] } });
}
export function computeSscRate(input: { cssMgPerL?: number, clearanceLPerHour?: number }): Result<{ doseRateMgPerHour: number; tableData: TableData }> {
  const cssMgPerL = input?.cssMgPerL ?? 2, clearanceLPerHour = input?.clearanceLPerHour ?? 5;
  if (!Number.isFinite(cssMgPerL) || cssMgPerL < 0 || cssMgPerL > 1000000000000 || !Number.isFinite(clearanceLPerHour) || clearanceLPerHour <= 0 || clearanceLPerHour > 1000000000)
    return { ok: false, error: "Require cssMgPerL in [0, 1000000000000], clearanceLPerHour in (0, 1000000000]." };
  const doseRateMgPerHour = cssMgPerL * clearanceLPerHour;
  return finiteOk({ ok: true, doseRateMgPerHour, tableData: { columns: ["Dose rate (mg/h)", "Value"], rows: [["Dose rate (mg/h)", String(Number(doseRateMgPerHour.toPrecision(6)))]] } });
}
