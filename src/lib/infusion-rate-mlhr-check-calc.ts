// Batch 220: Infusion rate from volume and duration, plus duration at a set rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIfrRate(input: { volumeMl?: number, durationHours?: number }): Result<{ rateMlPerHour: number; tableData: TableData }> {
  const volumeMl = input?.volumeMl ?? 500, durationHours = input?.durationHours ?? 4;
  if (!Number.isFinite(volumeMl) || volumeMl < 0 || volumeMl > 1000000000 || !Number.isFinite(durationHours) || durationHours <= 0 || durationHours > 1000000)
    return { ok: false, error: "Require volumeMl in [0, 1000000000], durationHours in (0, 1000000]." };
  const rateMlPerHour = volumeMl / durationHours;
  return finiteOk({ ok: true, rateMlPerHour, tableData: { columns: ["Rate", "Value"], rows: [["Rate (mL/h)", String(Number(rateMlPerHour.toPrecision(6)))]] } });
}
export function computeIfrDuration(input: { volumeMl?: number, rateMlPerHour?: number }): Result<{ durationHours: number; tableData: TableData }> {
  const volumeMl = input?.volumeMl ?? 500, rateMlPerHour = input?.rateMlPerHour ?? 125;
  if (!Number.isFinite(volumeMl) || volumeMl < 0 || volumeMl > 1000000000 || !Number.isFinite(rateMlPerHour) || rateMlPerHour <= 0 || rateMlPerHour > 1000000000)
    return { ok: false, error: "Require volumeMl in [0, 1000000000], rateMlPerHour in (0, 1000000000]." };
  const durationHours = volumeMl / rateMlPerHour;
  return finiteOk({ ok: true, durationHours, tableData: { columns: ["Duration", "Value"], rows: [["Duration (h)", String(Number(durationHours.toPrecision(6)))]] } });
}
