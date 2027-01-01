// Batch 223: Expected count from a whole total count and proportion, plus proportion from expected and total counts.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent/proportion strictly below its cap must not display as
// exactly the cap (100 / 1) at 6 sig figs; keep enough digits (sweep204 odds).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computeEcpExpected(input: { totalCount?: number, proportion?: number }): Result<{ expectedCount: number; tableData: TableData }> {
  const totalCount = input?.totalCount ?? 200, proportion = input?.proportion ?? 0.25;
  if (!(Number.isInteger(totalCount) && totalCount >= 1 && totalCount <= 1000000000 && proportion >= 0 && proportion <= 1))
    return { ok: false, error: "Require a whole total count in [1, 1000000000] and proportion in [0, 1]." };
  const expectedCount = totalCount * proportion;
  return finiteOk({ ok: true, expectedCount, tableData: { columns: ["Expected Count from Proportion", "Value"], rows: [["Expected count", fmt(expectedCount)]] } });
}
export function computeEcpProportion(input: { expectedCount?: number, totalCount?: number }): Result<{ proportion: number; tableData: TableData }> {
  const expectedCount = input?.expectedCount ?? 50, totalCount = input?.totalCount ?? 200;
  if (!(expectedCount >= 0 && Number.isInteger(totalCount) && totalCount >= 1 && totalCount <= 1000000000 && expectedCount <= totalCount))
    return { ok: false, error: "Require 0 <= expected count <= whole total count <= 1000000000 with total count >= 1." };
  const proportion = expectedCount / totalCount;
  return finiteOk({ ok: true, proportion, tableData: { columns: ["Expected Count from Proportion", "Value"], rows: [["Proportion", fmtBounded(proportion)]] } });
}
