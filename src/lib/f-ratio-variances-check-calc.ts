// Batch 224: F ratio as the first variance divided by the second, plus first variance from the F ratio and second variance.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeFrvRatio(input: { firstVariance?: number, secondVariance?: number }): Result<{ ratio: number; tableData: TableData }> {
  const firstVariance = input?.firstVariance ?? 18, secondVariance = input?.secondVariance ?? 9;
  if (!(firstVariance >= 0 && firstVariance <= 1000000000000 && secondVariance > 0 && secondVariance <= 1000000000000))
    return { ok: false, error: "Require first variance in [0, 1000000000000] and second variance in (0, 1000000000000]." };
  let ratio = firstVariance / secondVariance;
  if (ratio > 1000000 * (1 + 1e-9)) return { ok: false, error: "Implied F ratio exceeds the supported maximum 1000000." };
  ratio = Math.min(ratio, 1000000);
  return finiteOk({ ok: true, ratio, tableData: { columns: ["F Ratio of Variances", "Value"], rows: [["F ratio", fmt(ratio)]] } });
}
export function computeFrvVariance(input: { ratio?: number, secondVariance?: number }): Result<{ firstVariance: number; tableData: TableData }> {
  const ratio = input?.ratio ?? 2, secondVariance = input?.secondVariance ?? 9;
  if (!(ratio >= 0 && ratio <= 1000000 && secondVariance > 0 && secondVariance <= 1000000000000))
    return { ok: false, error: "Require F ratio in [0, 1000000] and second variance in (0, 1000000000000]." };
  let firstVariance = ratio * secondVariance;
  if (firstVariance > 1000000000000 * (1 + 1e-9)) return { ok: false, error: "Implied first variance exceeds the supported maximum 1000000000000." };
  firstVariance = Math.min(firstVariance, 1000000000000);
  return finiteOk({ ok: true, firstVariance, tableData: { columns: ["F Ratio of Variances", "Value"], rows: [["First variance", fmt(firstVariance)]] } });
}
