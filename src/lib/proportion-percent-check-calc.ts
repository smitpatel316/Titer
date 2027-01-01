// Batch 223: Percent from whole success and total counts, plus total count from successes and percent.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent/proportion strictly below its cap must not display as
// exactly the cap (100 / 1) at 6 sig figs; keep enough digits (sweep204 odds).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computePpcPercent(input: { successes?: number, totalCount?: number }): Result<{ percent: number; tableData: TableData }> {
  const successes = input?.successes ?? 45, totalCount = input?.totalCount ?? 60;
  if (!(Number.isInteger(successes) && Number.isInteger(totalCount) && successes >= 0 && totalCount >= 1 && successes <= totalCount && totalCount <= 1000000000))
    return { ok: false, error: "Require whole counts with 0 <= successes <= total count <= 1000000000 and total count >= 1." };
  const percent = 100 * successes / totalCount;
  return finiteOk({ ok: true, percent, tableData: { columns: ["Proportion Percent", "Value"], rows: [["Percent (%)", fmtBounded(percent)]] } });
}
export function computePpcTotal(input: { successes?: number, percent?: number }): Result<{ totalCount: number; tableData: TableData }> {
  const successes = input?.successes ?? 45, percent = input?.percent ?? 75;
  if (!(Number.isInteger(successes) && successes >= 1 && successes <= 1000000000 && percent > 0 && percent <= 100 && Math.abs(100 * successes / percent - Math.round(100 * successes / percent)) < 1e-9))
    return { ok: false, error: "Require whole successes in [1, 1000000000], percent in (0, 100], and an implied whole total count." };
  const totalCount = Math.round(100 * successes / percent);
  if (totalCount > 1000000000) return { ok: false, error: "Implied total count exceeds the supported maximum 1000000000." };
  return finiteOk({ ok: true, totalCount, tableData: { columns: ["Proportion Percent", "Value"], rows: [["Total count", String(totalCount)]] } });
}
