// Batch 223: Total loading volume from a whole well count and per-well volume, plus per-well volume from total and wells.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeGwvTotal(input: { wellCount?: number, volumePerWellUl?: number }): Result<{ totalVolumeUl: number; tableData: TableData }> {
  const wellCount = input?.wellCount ?? 12, volumePerWellUl = input?.volumePerWellUl ?? 20;
  if (!(Number.isInteger(wellCount) && wellCount >= 1 && wellCount <= 10000 && volumePerWellUl >= 0 && volumePerWellUl <= 10000))
    return { ok: false, error: "Require a whole well count in [1, 10000] and per-well volume in [0, 10000] uL." };
  const totalVolumeUl = wellCount * volumePerWellUl;
  return finiteOk({ ok: true, totalVolumeUl, tableData: { columns: ["Gel Well Volume", "Value"], rows: [["Total volume (uL)", fmt(totalVolumeUl)]] } });
}
export function computeGwvPerWell(input: { totalVolumeUl?: number, wellCount?: number }): Result<{ volumePerWellUl: number; tableData: TableData }> {
  const totalVolumeUl = input?.totalVolumeUl ?? 240, wellCount = input?.wellCount ?? 12;
  if (!(totalVolumeUl >= 0 && totalVolumeUl <= 100000000 && Number.isInteger(wellCount) && wellCount >= 1 && wellCount <= 10000))
    return { ok: false, error: "Require total volume in [0, 100000000] uL and a whole well count in [1, 10000]." };
  const volumePerWellUl = totalVolumeUl / wellCount;
  if (volumePerWellUl > 10000) return { ok: false, error: "Implied per-well volume exceeds the supported maximum 10000 uL." };
  return finiteOk({ ok: true, volumePerWellUl, tableData: { columns: ["Gel Well Volume", "Value"], rows: [["Volume per well (uL)", fmt(volumePerWellUl)]] } });
}
