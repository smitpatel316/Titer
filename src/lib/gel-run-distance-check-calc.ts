// Batch 224: Gel band migration distance from migration rate and run duration, plus migration rate from distance and duration.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeGrdDistance(input: { rateMmPerMinute?: number, durationMinutes?: number }): Result<{ distanceMm: number; tableData: TableData }> {
  const rateMmPerMinute = input?.rateMmPerMinute ?? 2.5, durationMinutes = input?.durationMinutes ?? 40;
  if (!(rateMmPerMinute >= 0 && rateMmPerMinute <= 1000 && durationMinutes >= 0 && durationMinutes <= 100000))
    return { ok: false, error: "Require rate in [0, 1000] mm/min and duration in [0, 100000] minutes." };
  const distanceMm = rateMmPerMinute * durationMinutes;
  return finiteOk({ ok: true, distanceMm, tableData: { columns: ["Gel Run Distance", "Value"], rows: [["Distance (mm)", fmt(distanceMm)]] } });
}
export function computeGrdRate(input: { distanceMm?: number, durationMinutes?: number }): Result<{ rateMmPerMinute: number; tableData: TableData }> {
  const distanceMm = input?.distanceMm ?? 100, durationMinutes = input?.durationMinutes ?? 40;
  if (!(distanceMm >= 0 && distanceMm <= 100000000 && durationMinutes > 0 && durationMinutes <= 100000))
    return { ok: false, error: "Require distance in [0, 100000000] mm and duration in (0, 100000] minutes." };
  let rateMmPerMinute = distanceMm / durationMinutes;
  if (rateMmPerMinute > 1000 * (1 + 1e-9)) return { ok: false, error: "Implied migration rate exceeds the supported maximum 1000." };
  rateMmPerMinute = Math.min(rateMmPerMinute, 1000);
  return finiteOk({ ok: true, rateMmPerMinute, tableData: { columns: ["Gel Run Distance", "Value"], rows: [["Rate (mm/min)", fmt(rateMmPerMinute)]] } });
}
