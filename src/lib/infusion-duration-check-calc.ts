// Batch 227: Infusion duration from total infusion volume and infusion rate, plus total infusion volume from duration and rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeIduDuration(input: { totalInfusionMl?: number, infusionRateMlPerHour?: number }): Result<{ infusionDurationHours: number; tableData: TableData }> {
  const totalInfusionMl = input?.totalInfusionMl ?? 1000, infusionRateMlPerHour = input?.infusionRateMlPerHour ?? 125;
  if (!(totalInfusionMl >= 0 && totalInfusionMl <= 1000000000 && infusionRateMlPerHour > 0 && infusionRateMlPerHour <= 1000000 && totalInfusionMl / infusionRateMlPerHour <= 10000000))
    return { ok: false, error: "Require total infusion volume in [0, 1000000000] mL, infusion rate in (0, 1000000] mL/hour, and an implied duration <= 10000000 hours." };
  const infusionDurationHours = totalInfusionMl / infusionRateMlPerHour;
  return finiteOk({ ok: true, infusionDurationHours, tableData: { columns: ["Infusion Duration", "Value"], rows: [["Infusion duration (hours)", fmt(infusionDurationHours)]] } });
}
export function computeIduTotal(input: { infusionDurationHours?: number, infusionRateMlPerHour?: number }): Result<{ totalInfusionMl: number; tableData: TableData }> {
  const infusionDurationHours = input?.infusionDurationHours ?? 8, infusionRateMlPerHour = input?.infusionRateMlPerHour ?? 125;
  if (!(infusionDurationHours >= 0 && infusionDurationHours <= 10000000 && infusionRateMlPerHour > 0 && infusionRateMlPerHour <= 1000000 && infusionDurationHours * infusionRateMlPerHour <= 1000000000))
    return { ok: false, error: "Require infusion duration in [0, 10000000] hours, infusion rate in (0, 1000000] mL/hour, and an implied total volume <= 1000000000 mL." };
  const totalInfusionMl = infusionDurationHours * infusionRateMlPerHour;
  return finiteOk({ ok: true, totalInfusionMl, tableData: { columns: ["Infusion Duration", "Value"], rows: [["Total infusion volume (mL)", fmt(totalInfusionMl)]] } });
}
