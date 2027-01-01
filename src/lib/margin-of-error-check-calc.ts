// Batch 225: Margin of error from z multiplier and standard error, plus standard error from margin and z multiplier.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeMoeMargin(input: { zScore?: number, standardError?: number }): Result<{ marginOfError: number; tableData: TableData }> {
  const zScore = input?.zScore ?? 1.96, standardError = input?.standardError ?? 2.5;
  if (!(zScore >= 0 && zScore <= 100 && standardError >= 0 && standardError <= 1000000000000 && zScore * standardError <= 1000000000000))
    return { ok: false, error: "Require z multiplier in [0, 100], standard error in [0, 1000000000000], and an implied margin of error <= 1000000000000." };
  const marginOfError = zScore * standardError;
  return finiteOk({ ok: true, marginOfError, tableData: { columns: ["Margin of Error", "Value"], rows: [["Margin of error", fmt(marginOfError)]] } });
}
export function computeMoeStandardError(input: { marginOfError?: number, zScore?: number }): Result<{ standardError: number; tableData: TableData }> {
  const marginOfError = input?.marginOfError ?? 4.9, zScore = input?.zScore ?? 1.96;
  if (!(marginOfError >= 0 && marginOfError <= 1000000000000 && zScore > 0 && zScore <= 100 && marginOfError / zScore <= 1000000000000))
    return { ok: false, error: "Require margin of error in [0, 1000000000000], z multiplier in (0, 100], and an implied standard error <= 1000000000000." };
  const standardError = marginOfError / zScore;
  return finiteOk({ ok: true, standardError, tableData: { columns: ["Margin of Error", "Value"], rows: [["Standard error", fmt(standardError)]] } });
}
