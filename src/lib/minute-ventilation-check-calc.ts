// Batch 224: Minute ventilation from tidal volume and whole breaths per minute, plus tidal volume from minute ventilation and breath rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeMvnVentilation(input: { tidalVolumeMl?: number, breathsPerMinute?: number }): Result<{ minuteVentilationMlPerMinute: number; tableData: TableData }> {
  const tidalVolumeMl = input?.tidalVolumeMl ?? 500, breathsPerMinute = input?.breathsPerMinute ?? 12;
  if (!(tidalVolumeMl >= 0 && tidalVolumeMl <= 10000 && breathsPerMinute >= 0 && breathsPerMinute <= 1000))
    return { ok: false, error: "Require tidal volume in [0, 10000] mL and a breath rate in [0, 1000] per minute." };
  const minuteVentilationMlPerMinute = tidalVolumeMl * breathsPerMinute;
  return finiteOk({ ok: true, minuteVentilationMlPerMinute, tableData: { columns: ["Minute Ventilation", "Value"], rows: [["Minute ventilation (mL/min)", fmt(minuteVentilationMlPerMinute)]] } });
}
export function computeMvnTidal(input: { minuteVentilationMlPerMinute?: number, breathsPerMinute?: number }): Result<{ tidalVolumeMl: number; tableData: TableData }> {
  const minuteVentilationMlPerMinute = input?.minuteVentilationMlPerMinute ?? 6000, breathsPerMinute = input?.breathsPerMinute ?? 12;
  if (!(minuteVentilationMlPerMinute >= 0 && minuteVentilationMlPerMinute <= 10000000 && breathsPerMinute > 0 && breathsPerMinute <= 1000))
    return { ok: false, error: "Require minute ventilation in [0, 10000000] mL/min and a breath rate in (0, 1000] per minute." };
  let tidalVolumeMl = minuteVentilationMlPerMinute / breathsPerMinute;
  if (tidalVolumeMl > 10000 * (1 + 1e-9)) return { ok: false, error: "Implied tidal volume exceeds the supported maximum 10000." };
  tidalVolumeMl = Math.min(tidalVolumeMl, 10000);
  return finiteOk({ ok: true, tidalVolumeMl, tableData: { columns: ["Minute Ventilation", "Value"], rows: [["Tidal volume (mL)", fmt(tidalVolumeMl)]] } });
}
