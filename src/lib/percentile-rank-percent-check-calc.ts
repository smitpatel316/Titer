// Batch 225: Percentile rank percent from count below and total count, plus whole count below from percent and total count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Bounded percent strictly below 100 must not display as exactly
// the cap at 6 sig figs; keep enough digits (sweep205).
const fmtBounded = (x: number): string => String(x); // shortest round-trip: re-entering displayed percent must imply the same whole count (CR #1049)

export function computePrkPercent(input: { countBelow?: number, totalCount?: number }): Result<{ percentileRankPercent: number; tableData: TableData }> {
  const countBelow = input?.countBelow ?? 45, totalCount = input?.totalCount ?? 60;
  if (!(Number.isInteger(countBelow) && Number.isInteger(totalCount) && countBelow >= 0 && totalCount >= 1 && countBelow <= totalCount && totalCount <= 1000000000))
    return { ok: false, error: "Require whole counts with 0 <= count below <= total count <= 1000000000 and total count >= 1." };
  const percentileRankPercent = 100 * countBelow / totalCount;
  return finiteOk({ ok: true, percentileRankPercent, tableData: { columns: ["Percentile Rank Percent", "Value"], rows: [["Percentile rank (%)", fmtBounded(percentileRankPercent)]] } });
}
export function computePrkCountBelow(input: { percentileRankPercent?: number, totalCount?: number }): Result<{ countBelow: number; tableData: TableData }> {
  const percentileRankPercent = input?.percentileRankPercent ?? 75, totalCount = input?.totalCount ?? 60;
  if (!(percentileRankPercent >= 0 && percentileRankPercent <= 100 && Number.isInteger(totalCount) && totalCount >= 1 && totalCount <= 1000000000 && Math.abs(percentileRankPercent * totalCount / 100 - Math.round(percentileRankPercent * totalCount / 100)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(percentileRankPercent * totalCount / 100))))
    return { ok: false, error: "Require percentile rank percent in [0, 100], a whole total count in [1, 1000000000], and an implied whole count below." };
  const countBelow = Math.round(percentileRankPercent * totalCount / 100);
  return finiteOk({ ok: true, countBelow, tableData: { columns: ["Percentile Rank Percent", "Value"], rows: [["Count below", String(countBelow)]] } });
}
