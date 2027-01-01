// Batch 223: One trapezoidal AUC segment from the average of endpoint concentrations and the time interval, plus average concentration from segment AUC and interval.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeAtsSegment(input: { averageConcentration?: number, timeIntervalHours?: number }): Result<{ aucSegment: number; tableData: TableData }> {
  const averageConcentration = input?.averageConcentration ?? 4, timeIntervalHours = input?.timeIntervalHours ?? 2;
  if (!(averageConcentration >= 0 && averageConcentration <= 1000000000 && timeIntervalHours > 0 && timeIntervalHours <= 100000))
    return { ok: false, error: "Require average concentration in [0, 1000000000] and time interval in (0, 100000] hours." };
  const aucSegment = averageConcentration * timeIntervalHours;
  if (aucSegment > 1000000000000) return { ok: false, error: "Implied AUC segment exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, aucSegment, tableData: { columns: ["AUC Trapezoid Segment", "Value"], rows: [["AUC segment", fmt(aucSegment)]] } });
}
export function computeAtsAverage(input: { aucSegment?: number, timeIntervalHours?: number }): Result<{ averageConcentration: number; tableData: TableData }> {
  const aucSegment = input?.aucSegment ?? 8, timeIntervalHours = input?.timeIntervalHours ?? 2;
  if (!(aucSegment >= 0 && aucSegment <= 1000000000000 && timeIntervalHours > 0 && timeIntervalHours <= 100000))
    return { ok: false, error: "Require AUC segment in [0, 1000000000000] and time interval in (0, 100000] hours." };
  const averageConcentration = aucSegment / timeIntervalHours;
  if (averageConcentration > 1000000000) return { ok: false, error: "Implied average concentration exceeds the supported maximum 1000000000." };
  return finiteOk({ ok: true, averageConcentration, tableData: { columns: ["AUC Trapezoid Segment", "Value"], rows: [["Average concentration", fmt(averageConcentration)]] } });
}
