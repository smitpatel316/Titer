// Batch 227: Total step distance from whole step count and stride length, plus whole step count from total distance and stride length.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeStpDistance(input: { stepCount?: number, strideLengthM?: number }): Result<{ totalDistanceM: number; tableData: TableData }> {
  const stepCount = input?.stepCount ?? 10000, strideLengthM = input?.strideLengthM ?? 0.75;
  if (!(Number.isInteger(stepCount) && stepCount >= 0 && stepCount <= 1000000000 && strideLengthM > 0 && strideLengthM <= 100 && stepCount * strideLengthM <= 100000000000))
    return { ok: false, error: "Require a whole step count in [0, 1000000000], stride length in (0, 100] m, and an implied total distance <= 100000000000 m." };
  const totalDistanceM = stepCount * strideLengthM;
  return finiteOk({ ok: true, totalDistanceM, tableData: { columns: ["Step Total Distance", "Value"], rows: [["Total distance (m)", fmt(totalDistanceM)]] } });
}
export function computeStpCount(input: { totalDistanceM?: number, strideLengthM?: number }): Result<{ stepCount: number; tableData: TableData }> {
  const totalDistanceM = input?.totalDistanceM ?? 7500, strideLengthM = input?.strideLengthM ?? 0.75;
  if (!(totalDistanceM >= 0 && totalDistanceM <= 100000000000 && strideLengthM > 0 && strideLengthM <= 100 && totalDistanceM / strideLengthM <= 1000000000 && isWhole(totalDistanceM / strideLengthM)))
    return { ok: false, error: "Require total distance in [0, 100000000000] m, stride length in (0, 100] m, and an implied whole step count <= 1000000000." };
  const stepCount = Math.round(totalDistanceM / strideLengthM);
  return finiteOk({ ok: true, stepCount, tableData: { columns: ["Step Total Distance", "Value"], rows: [["Step count", String(stepCount)]] } });
}
