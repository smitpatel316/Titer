// Batch 218: diagnostic likelihood ratios and post-test probability.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDlrRatios(input: { sensitivityPct?: number; specificityPct?: number }): Result<{ lrPositive: number; lrNegative: number; tableData: TableData }> {
  const sens = input?.sensitivityPct ?? 90, spec = input?.specificityPct ?? 95;
  if (![sens, spec].every((x) => Number.isFinite(x) && x > 0 && x < 100))
    return { ok: false, error: "Require sensitivityPct and specificityPct strictly inside (0, 100) so both LRs are finite." };
  const lrPositive = sens / (100 - spec);
  const lrNegative = (100 - sens) / spec;
  return finiteOk({ ok: true, lrPositive, lrNegative, tableData: { columns: ["Likelihood Ratios", "Value"], rows: [["LR+", lrPositive.toFixed(2)], ["LR-", lrNegative.toFixed(3)]] } });
}

export function computeDlrPosttest(input: { pretestPct?: number; likelihoodRatio?: number }): Result<{ posttestPct: number; tableData: TableData }> {
  const pre = input?.pretestPct ?? 20, lr = input?.likelihoodRatio ?? 18;
  if (!Number.isFinite(pre) || pre <= 0 || pre >= 100 || !Number.isFinite(lr) || lr <= 0 || lr > 1e12)
    return { ok: false, error: "Require pretestPct strictly inside (0, 100) and likelihoodRatio > 0." };
  // Log-odds form. With pre < 100 and lr <= 1e12, preOdds*lr stays
  // below about 7.04e27, so the direct odds product does not
  // overflow; log-odds keeps the near-100% boundary stable.
  const logOdds = Math.log(pre / (100 - pre)) + Math.log(lr);
  const posttestPct = logOdds >= 0
    ? 100 / (1 + Math.exp(-logOdds))
    : (100 * Math.exp(logOdds)) / (1 + Math.exp(logOdds));
  return finiteOk({ ok: true, posttestPct, tableData: { columns: ["Post-test Probability", "Value"], rows: [["Post-test %", `${posttestPct.toFixed(1)}%`]] } });
}
