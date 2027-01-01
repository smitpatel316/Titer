// Batch 225: T statistic from mean difference and standard error, plus mean difference from t statistic and standard error.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeTsmStatistic(input: { meanDifference?: number, standardError?: number }): Result<{ tStatistic: number; tableData: TableData }> {
  const meanDifference = input?.meanDifference ?? 2, standardError = input?.standardError ?? 0.5;
  if (!(meanDifference >= -1000000000000 && meanDifference <= 1000000000000 && standardError > 0 && standardError <= 1000000000000 && Math.abs(meanDifference / standardError) <= 1000000))
    return { ok: false, error: "Require mean difference in [-1000000000000, 1000000000000], standard error in (0, 1000000000000], and an implied t statistic within [-1000000, 1000000]." };
  const tStatistic = meanDifference / standardError;
  return finiteOk({ ok: true, tStatistic, tableData: { columns: ["T Statistic from Mean Difference", "Value"], rows: [["T statistic", fmt(tStatistic)]] } });
}
export function computeTsmDifference(input: { tStatistic?: number, standardError?: number }): Result<{ meanDifference: number; tableData: TableData }> {
  const tStatistic = input?.tStatistic ?? 4, standardError = input?.standardError ?? 0.5;
  if (!(tStatistic >= -1000000 && tStatistic <= 1000000 && standardError > 0 && standardError <= 1000000000000 && Math.abs(tStatistic * standardError) <= 1000000000000))
    return { ok: false, error: "Require t statistic in [-1000000, 1000000], standard error in (0, 1000000000000], and an implied mean difference within [-1000000000000, 1000000000000]." };
  const meanDifference = tStatistic * standardError;
  return finiteOk({ ok: true, meanDifference, tableData: { columns: ["T Statistic from Mean Difference", "Value"], rows: [["Mean difference", fmt(meanDifference)]] } });
}
