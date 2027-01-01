// Batch 225: Whole aliquot count from total and per-aliquot volumes, plus total volume from aliquot count and per-aliquot volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeAlqCount(input: { totalVolumeUl?: number, aliquotVolumeUl?: number }): Result<{ aliquotCount: number; tableData: TableData }> {
  const totalVolumeUl = input?.totalVolumeUl ?? 1000, aliquotVolumeUl = input?.aliquotVolumeUl ?? 50;
  if (!(totalVolumeUl >= 0 && totalVolumeUl <= 1000000000 && aliquotVolumeUl > 0 && aliquotVolumeUl <= 1000000000 && totalVolumeUl / aliquotVolumeUl <= 10000000 && Math.abs(totalVolumeUl / aliquotVolumeUl - Math.round(totalVolumeUl / aliquotVolumeUl)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(totalVolumeUl / aliquotVolumeUl))))
    return { ok: false, error: "Require total volume in [0, 1000000000] uL, volume per aliquot in (0, 1000000000] uL, and an implied whole aliquot count <= 10000000." };
  const aliquotCount = Math.round(totalVolumeUl / aliquotVolumeUl);
  return finiteOk({ ok: true, aliquotCount, tableData: { columns: ["Aliquot Count", "Value"], rows: [["Aliquot count", String(aliquotCount)]] } });
}
export function computeAlqTotal(input: { aliquotCount?: number, aliquotVolumeUl?: number }): Result<{ totalVolumeUl: number; tableData: TableData }> {
  const aliquotCount = input?.aliquotCount ?? 20, aliquotVolumeUl = input?.aliquotVolumeUl ?? 50;
  if (!(Number.isInteger(aliquotCount) && aliquotCount >= 0 && aliquotCount <= 10000000 && aliquotVolumeUl > 0 && aliquotVolumeUl <= 1000000000 && aliquotCount * aliquotVolumeUl <= 1000000000))
    return { ok: false, error: "Require a whole aliquot count in [0, 10000000], volume per aliquot in (0, 1000000000] uL, and an implied total volume <= 1000000000 uL." };
  const totalVolumeUl = aliquotCount * aliquotVolumeUl;
  return finiteOk({ ok: true, totalVolumeUl, tableData: { columns: ["Aliquot Count", "Value"], rows: [["Total volume (uL)", fmt(totalVolumeUl)]] } });
}
