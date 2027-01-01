// Batch 224: Peak-to-trough concentration ratio, plus trough concentration from peak concentration and the ratio.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePtrRatio(input: { peakConcentration?: number, troughConcentration?: number }): Result<{ ratio: number; tableData: TableData }> {
  const peakConcentration = input?.peakConcentration ?? 40, troughConcentration = input?.troughConcentration ?? 10;
  if (!(peakConcentration >= 0 && peakConcentration <= 1000000 && troughConcentration > 0 && troughConcentration <= 1000000 && peakConcentration >= troughConcentration))
    return { ok: false, error: "Require peak concentration in [0, 1000000] and trough concentration in (0, 1000000] with peak >= trough." };
  let ratio = peakConcentration / troughConcentration;
  if (ratio > 1000000 * (1 + 1e-9)) return { ok: false, error: "Implied peak/trough ratio exceeds the supported maximum 1000000." };
  ratio = Math.min(ratio, 1000000);
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Peak / Trough Ratio", "Value"], rows: [["Peak/trough ratio", fmt(ratio)]] } });
}
export function computePtrTrough(input: { peakConcentration?: number, ratio?: number }): Result<{ troughConcentration: number; tableData: TableData }> {
  const peakConcentration = input?.peakConcentration ?? 40, ratio = input?.ratio ?? 4;
  if (!(peakConcentration > 0 && peakConcentration <= 1000000 && ratio >= 1 && ratio <= 1000000))
    return { ok: false, error: "Require peak concentration in (0, 1000000] and peak/trough ratio in [1, 1000000]; a zero peak has no positive trough at a positive ratio." };
  const troughConcentration = peakConcentration / ratio;
  return finiteOk({ ok: true, troughConcentration, tableData: { columns: ["Peak / Trough Ratio", "Value"], rows: [["Trough concentration", fmt(troughConcentration)]] } });
}
