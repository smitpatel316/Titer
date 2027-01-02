// Batch 226: Whole culture flask count from total media volume and media volume per flask, plus total media volume from flask count and volume per flask.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeCfcCount(input: { totalMediaMl?: number, mediaPerFlaskMl?: number }): Result<{ flaskCount: number; tableData: TableData }> {
  const totalMediaMl = input?.totalMediaMl ?? 2000, mediaPerFlaskMl = input?.mediaPerFlaskMl ?? 500;
  if (!(totalMediaMl >= 0 && totalMediaMl <= 1000000000000 && mediaPerFlaskMl > 0 && mediaPerFlaskMl <= 1000000 && totalMediaMl / mediaPerFlaskMl <= 10000000 && isWhole(totalMediaMl / mediaPerFlaskMl)))
    return { ok: false, error: "Require total media volume in [0, 1000000000000] mL, media volume per flask in (0, 1000000] mL, and an implied whole flask count <= 10000000." };
  const flaskCount = Math.round(totalMediaMl / mediaPerFlaskMl);
  return finiteOk({ ok: true, flaskCount, tableData: { columns: ["Culture Flask Count", "Value"], rows: [["Flask count", String(flaskCount)]] } });
}
export function computeCfcTotal(input: { flaskCount?: number, mediaPerFlaskMl?: number }): Result<{ totalMediaMl: number; tableData: TableData }> {
  const flaskCount = input?.flaskCount ?? 4, mediaPerFlaskMl = input?.mediaPerFlaskMl ?? 500;
  if (!(Number.isInteger(flaskCount) && flaskCount >= 0 && flaskCount <= 10000000 && typeof mediaPerFlaskMl === "number" && mediaPerFlaskMl >= 0 && mediaPerFlaskMl <= 1000000 && flaskCount * mediaPerFlaskMl <= 1000000000000))
    return { ok: false, error: "Require a whole flask count in [0, 10000000], media volume per flask in [0, 1000000] mL, and an implied total media volume <= 1000000000000 mL." };
  const totalMediaMl = flaskCount * mediaPerFlaskMl;
  return finiteOk({ ok: true, totalMediaMl, tableData: { columns: ["Culture Flask Count", "Value"], rows: [["Total media volume (mL)", fmt(totalMediaMl)]] } });
}
