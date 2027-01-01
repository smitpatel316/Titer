// Batch 224: Total sample count from a whole group count and whole count per group, plus count per group from total count and group count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeStgTotal(input: { groupCount?: number, perGroupCount?: number }): Result<{ totalCount: number; tableData: TableData }> {
  const groupCount = input?.groupCount ?? 4, perGroupCount = input?.perGroupCount ?? 25;
  if (!(Number.isInteger(groupCount) && Number.isInteger(perGroupCount) && groupCount >= 1 && groupCount <= 100000 && perGroupCount >= 0 && perGroupCount <= 1000000))
    return { ok: false, error: "Require a whole group count in [1, 100000] and a whole count per group in [0, 1000000]." };
  const totalCount = groupCount * perGroupCount;
  return finiteOk({ ok: true, totalCount, tableData: { columns: ["Sample Total from Groups", "Value"], rows: [["Total count", String(totalCount)]] } });
}
export function computeStgPerGroup(input: { totalCount?: number, groupCount?: number }): Result<{ perGroupCount: number; tableData: TableData }> {
  const totalCount = input?.totalCount ?? 100, groupCount = input?.groupCount ?? 4;
  if (!(Number.isInteger(totalCount) && Number.isInteger(groupCount) && totalCount >= 0 && totalCount <= 100000000000 && groupCount >= 1 && groupCount <= 100000 && totalCount / groupCount <= 1000000 && Math.abs(totalCount / groupCount - Math.round(totalCount / groupCount)) < 1e-9))
    return { ok: false, error: "Require a whole total count in [0, 100000000000], a whole group count in [1, 100000], and an implied whole count per group <= 1000000." };
  const perGroupCount = totalCount / groupCount;
  return finiteOk({ ok: true, perGroupCount, tableData: { columns: ["Sample Total from Groups", "Value"], rows: [["Count per group", String(perGroupCount)]] } });
}
