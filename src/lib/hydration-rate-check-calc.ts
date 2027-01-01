// Batch 223: Hydration rate in mL/hour from total volume and duration, plus total volume from rate and duration.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeHydRate(input: { totalVolumeMl?: number, durationHours?: number }): Result<{ rateMlPerHour: number; tableData: TableData }> {
  const totalVolumeMl = input?.totalVolumeMl ?? 2400, durationHours = input?.durationHours ?? 12;
  if (!(totalVolumeMl >= 0 && totalVolumeMl <= 1000000 && durationHours > 0 && durationHours <= 10000))
    return { ok: false, error: "Require total volume in [0, 1000000] mL and duration in (0, 10000] hours." };
  const rateMlPerHour = totalVolumeMl / durationHours;
  if (rateMlPerHour > 100000) return { ok: false, error: "Implied rate exceeds the supported maximum 100000 mL/hour." };
  return finiteOk({ ok: true, rateMlPerHour, tableData: { columns: ["Hydration Rate", "Value"], rows: [["Rate (mL/hour)", fmt(rateMlPerHour)]] } });
}
export function computeHydTotal(input: { rateMlPerHour?: number, durationHours?: number }): Result<{ totalVolumeMl: number; tableData: TableData }> {
  const rateMlPerHour = input?.rateMlPerHour ?? 200, durationHours = input?.durationHours ?? 12;
  if (!(rateMlPerHour >= 0 && rateMlPerHour <= 100000 && durationHours > 0 && durationHours <= 10000))
    return { ok: false, error: "Require rate in [0, 100000] mL/hour and duration in (0, 10000] hours." };
  const totalVolumeMl = rateMlPerHour * durationHours;
  if (totalVolumeMl > 1000000) return { ok: false, error: "Implied total volume exceeds the supported maximum 1000000 mL." };
  return finiteOk({ ok: true, totalVolumeMl, tableData: { columns: ["Hydration Rate", "Value"], rows: [["Total volume (mL)", fmt(totalVolumeMl)]] } });
}
