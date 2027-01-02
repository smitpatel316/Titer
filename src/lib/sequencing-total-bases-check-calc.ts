// Batch 227: Total sequenced bases from whole read count and whole read length, plus whole read count from total bases and read length.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeStbTotal(input: { readCount?: number, readLengthBp?: number }): Result<{ totalBases: number; tableData: TableData }> {
  const readCount = input?.readCount ?? 1000000, readLengthBp = input?.readLengthBp ?? 150;
  if (!(Number.isInteger(readCount) && readCount >= 0 && readCount <= 1000000000000 && Number.isInteger(readLengthBp) && readLengthBp > 0 && readLengthBp <= 1000000 && readCount * readLengthBp <= 1000000000000000))
    return { ok: false, error: "Require a whole read count in [0, 1000000000000], a whole read length in (0, 1000000] bp, and an implied total bases <= 1000000000000000." };
  const totalBases = readCount * readLengthBp;
  return finiteOk({ ok: true, totalBases, tableData: { columns: ["Sequencing Total Bases", "Value"], rows: [["Total bases", String(totalBases)]] } });
}
export function computeStbCount(input: { totalBases?: number, readLengthBp?: number }): Result<{ readCount: number; tableData: TableData }> {
  const totalBases = input?.totalBases ?? 150000000, readLengthBp = input?.readLengthBp ?? 150;
  if (!(Number.isInteger(totalBases) && totalBases >= 0 && totalBases <= 1000000000000000 && Number.isInteger(readLengthBp) && readLengthBp > 0 && readLengthBp <= 1000000 && totalBases / readLengthBp <= 1000000000000 && isWhole(totalBases / readLengthBp)))
    return { ok: false, error: "Require whole total bases in [0, 1000000000000000], a whole read length in (0, 1000000] bp, and an implied whole read count <= 1000000000000." };
  const readCount = Math.round(totalBases / readLengthBp);
  return finiteOk({ ok: true, readCount, tableData: { columns: ["Sequencing Total Bases", "Value"], rows: [["Read count", String(readCount)]] } });
}
