// Batch 225: Total gel buffer volume from buffer per gel and gel count, plus whole gel count from total buffer and buffer per gel.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeGbvTotal(input: { bufferPerGelMl?: number, gelCount?: number }): Result<{ totalBufferMl: number; tableData: TableData }> {
  const bufferPerGelMl = input?.bufferPerGelMl ?? 500, gelCount = input?.gelCount ?? 4;
  if (!(bufferPerGelMl >= 0 && bufferPerGelMl <= 1000000 && Number.isInteger(gelCount) && gelCount >= 0 && gelCount <= 100000 && bufferPerGelMl * gelCount <= 1000000000))
    return { ok: false, error: "Require buffer per gel in [0, 1000000] mL, a whole gel count in [0, 100000], and an implied total buffer volume <= 1000000000 mL." };
  const totalBufferMl = bufferPerGelMl * gelCount;
  return finiteOk({ ok: true, totalBufferMl, tableData: { columns: ["Gel Buffer Volume", "Value"], rows: [["Total buffer volume (mL)", fmt(totalBufferMl)]] } });
}
export function computeGbvGels(input: { totalBufferMl?: number, bufferPerGelMl?: number }): Result<{ gelCount: number; tableData: TableData }> {
  const totalBufferMl = input?.totalBufferMl ?? 2000, bufferPerGelMl = input?.bufferPerGelMl ?? 500;
  if (!(totalBufferMl >= 0 && totalBufferMl <= 1000000000 && bufferPerGelMl > 0 && bufferPerGelMl <= 1000000 && totalBufferMl / bufferPerGelMl <= 100000 && Math.abs(totalBufferMl / bufferPerGelMl - Math.round(totalBufferMl / bufferPerGelMl)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(totalBufferMl / bufferPerGelMl))))
    return { ok: false, error: "Require total buffer volume in [0, 1000000000] mL, buffer per gel in (0, 1000000] mL, and an implied whole gel count <= 100000." };
  const gelCount = Math.round(totalBufferMl / bufferPerGelMl);
  return finiteOk({ ok: true, gelCount, tableData: { columns: ["Gel Buffer Volume", "Value"], rows: [["Gel count", fmt(gelCount)]] } });
}
