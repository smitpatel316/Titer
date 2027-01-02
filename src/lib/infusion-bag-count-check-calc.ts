// Batch 226: Whole infusion bag count from total infusion volume and volume per bag, plus total infusion volume from bag count and volume per bag.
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

export function computeIbcCount(input: { totalInfusionVolumeMl?: number, volumePerBagMl?: number }): Result<{ bagCount: number; tableData: TableData }> {
  const totalInfusionVolumeMl = input?.totalInfusionVolumeMl ?? 3000, volumePerBagMl = input?.volumePerBagMl ?? 1000;
  if (!(totalInfusionVolumeMl >= 0 && totalInfusionVolumeMl <= 1000000000000 && volumePerBagMl > 0 && volumePerBagMl <= 1000000 && totalInfusionVolumeMl / volumePerBagMl <= 10000000 && isWhole(totalInfusionVolumeMl / volumePerBagMl)))
    return { ok: false, error: "Require total infusion volume in [0, 1000000000000] mL, volume per bag in (0, 1000000] mL, and an implied whole bag count <= 10000000." };
  const bagCount = Math.round(totalInfusionVolumeMl / volumePerBagMl);
  return finiteOk({ ok: true, bagCount, tableData: { columns: ["Infusion Bag Count", "Value"], rows: [["Bag count", String(bagCount)]] } });
}
export function computeIbcTotal(input: { bagCount?: number, volumePerBagMl?: number }): Result<{ totalInfusionVolumeMl: number; tableData: TableData }> {
  const bagCount = input?.bagCount ?? 3, volumePerBagMl = input?.volumePerBagMl ?? 1000;
  if (!(Number.isInteger(bagCount) && bagCount >= 0 && bagCount <= 10000000 && typeof volumePerBagMl === "number" && volumePerBagMl >= 0 && volumePerBagMl <= 1000000 && bagCount * volumePerBagMl <= 1000000000000))
    return { ok: false, error: "Require a whole bag count in [0, 10000000], volume per bag in [0, 1000000] mL, and an implied total infusion volume <= 1000000000000 mL." };
  const totalInfusionVolumeMl = bagCount * volumePerBagMl;
  return finiteOk({ ok: true, totalInfusionVolumeMl, tableData: { columns: ["Infusion Bag Count", "Value"], rows: [["Total infusion volume (mL)", fmt(totalInfusionVolumeMl)]] } });
}
