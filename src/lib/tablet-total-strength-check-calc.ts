// Batch 227: Total tablet strength from whole tablet count and strength per tablet, plus whole tablet count from total strength and strength per tablet.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeTtsTotal(input: { tabletCount?: number, strengthPerTabletMg?: number }): Result<{ totalStrengthMg: number; tableData: TableData }> {
  const tabletCount = input?.tabletCount ?? 30, strengthPerTabletMg = input?.strengthPerTabletMg ?? 500;
  if (!(Number.isInteger(tabletCount) && tabletCount >= 0 && tabletCount <= 10000000 && strengthPerTabletMg > 0 && strengthPerTabletMg <= 1000000 && tabletCount * strengthPerTabletMg <= 1000000000000))
    return { ok: false, error: "Require a whole tablet count in [0, 10000000], strength per tablet in (0, 1000000] mg, and an implied total strength <= 1000000000000 mg." };
  const totalStrengthMg = tabletCount * strengthPerTabletMg;
  return finiteOk({ ok: true, totalStrengthMg, tableData: { columns: ["Tablet Total Strength", "Value"], rows: [["Total strength (mg)", fmt(totalStrengthMg)]] } });
}
export function computeTtsCount(input: { totalStrengthMg?: number, strengthPerTabletMg?: number }): Result<{ tabletCount: number; tableData: TableData }> {
  const totalStrengthMg = input?.totalStrengthMg ?? 15000, strengthPerTabletMg = input?.strengthPerTabletMg ?? 500;
  if (!(totalStrengthMg >= 0 && totalStrengthMg <= 1000000000000 && strengthPerTabletMg > 0 && strengthPerTabletMg <= 1000000 && totalStrengthMg / strengthPerTabletMg <= 10000000 && isWhole(totalStrengthMg / strengthPerTabletMg)))
    return { ok: false, error: "Require total strength in [0, 1000000000000] mg, strength per tablet in (0, 1000000] mg, and an implied whole tablet count <= 10000000." };
  const tabletCount = Math.round(totalStrengthMg / strengthPerTabletMg);
  return finiteOk({ ok: true, tabletCount, tableData: { columns: ["Tablet Total Strength", "Value"], rows: [["Tablet count", String(tabletCount)]] } });
}
