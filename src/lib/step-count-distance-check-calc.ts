// Batch 222: Distance from a whole step count and stride length, plus stride length from distance and step count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeScdDistance(input: { steps?: number, strideLengthM?: number }): Result<{ distanceKm: number; tableData: TableData }> {
  const steps = input?.steps ?? 10000, strideLengthM = input?.strideLengthM ?? 0.75;
  if (!(Number.isInteger(steps) && steps >= 1 && steps <= 10000000 && strideLengthM >= 0 && strideLengthM <= 5))
    return { ok: false, error: "Require steps an integer in [1, 10000000] and strideLengthM in [0, 5]." };
  const distanceKm = steps * strideLengthM / 1000;
  return finiteOk({ ok: true, distanceKm, tableData: { columns: ["Step Count Distance", "Value"], rows: [["Distance (km)", fmt(distanceKm)]] } });
}
export function computeScdStride(input: { distanceKm?: number, steps?: number }): Result<{ strideLengthM: number; tableData: TableData }> {
  const distanceKm = input?.distanceKm ?? 7.5, steps = input?.steps ?? 10000;
  if (!(distanceKm >= 0 && distanceKm <= 100000 && Number.isInteger(steps) && steps >= 1 && steps <= 10000000))
    return { ok: false, error: "Require distanceKm in [0, 100000] and steps an integer in [1, 10000000]." };
  const strideLengthM = distanceKm * 1000 / steps;
  if (strideLengthM > 5) return { ok: false, error: "Implied stride length exceeds the supported maximum 5 m/step." };
  return finiteOk({ ok: true, strideLengthM, tableData: { columns: ["Step Count Distance", "Value"], rows: [["Stride length (m/step)", fmt(strideLengthM)]] } });
}
