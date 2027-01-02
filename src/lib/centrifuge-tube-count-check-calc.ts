// Batch 227: Whole centrifuge tube count from total sample volume and volume per tube, plus total sample volume from tube count and volume per tube.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeCtcCount(input: { totalSampleMl?: number, volumePerTubeMl?: number }): Result<{ tubeCount: number; tableData: TableData }> {
  const totalSampleMl = input?.totalSampleMl ?? 300, volumePerTubeMl = input?.volumePerTubeMl ?? 50;
  if (!(totalSampleMl >= 0 && totalSampleMl <= 1000000000000 && volumePerTubeMl > 0 && volumePerTubeMl <= 1000000 && totalSampleMl / volumePerTubeMl <= 10000000 && isWhole(totalSampleMl / volumePerTubeMl)))
    return { ok: false, error: "Require total sample volume in [0, 1000000000000] mL, volume per tube in (0, 1000000] mL, and an implied whole tube count <= 10000000." };
  const tubeCount = Math.round(totalSampleMl / volumePerTubeMl);
  return finiteOk({ ok: true, tubeCount, tableData: { columns: ["Centrifuge Tube Count", "Value"], rows: [["Tube count", String(tubeCount)]] } });
}
export function computeCtcTotal(input: { tubeCount?: number, volumePerTubeMl?: number }): Result<{ totalSampleMl: number; tableData: TableData }> {
  const tubeCount = input?.tubeCount ?? 6, volumePerTubeMl = input?.volumePerTubeMl ?? 50;
  if (!(Number.isInteger(tubeCount) && tubeCount >= 0 && tubeCount <= 10000000 && volumePerTubeMl > 0 && volumePerTubeMl <= 1000000 && tubeCount * volumePerTubeMl <= 1000000000000))
    return { ok: false, error: "Require a whole tube count in [0, 10000000], volume per tube in (0, 1000000] mL, and an implied total sample volume <= 1000000000000 mL." };
  const totalSampleMl = tubeCount * volumePerTubeMl;
  return finiteOk({ ok: true, totalSampleMl, tableData: { columns: ["Centrifuge Tube Count", "Value"], rows: [["Total sample volume (mL)", fmt(totalSampleMl)]] } });
}
