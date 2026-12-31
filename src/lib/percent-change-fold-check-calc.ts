// Batch 218: percent change, fold change, log2FC and reverse.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computePcfChange(input: { baseline?: number; followUp?: number }): Result<{ percentChange: number | null; foldChange: number | null; log2FoldChange: number; tableData: TableData }> {
  const base = input?.baseline ?? 50, follow = input?.followUp ?? 75;
  if (!pos(base) || !pos(follow))
    return { ok: false, error: "Require baseline and followUp > 0 so fold/log2FC are defined." };
  // log2FC stays representable when the fold itself overflows
  // (followUp 1e12 / baseline 1e-300): null fold/percent instead
  // of finiteOk rejecting the whole result.
  const log2FoldChange = Math.log2(follow) - Math.log2(base);
  const foldRaw = follow / base;
  const foldChange = Number.isFinite(foldRaw) ? foldRaw : null;
  const pctRaw = foldChange === null ? null : (foldChange - 1) * 100;
  const percentChange = pctRaw !== null && Number.isFinite(pctRaw) ? pctRaw : null;
  return finiteOk({ ok: true, percentChange, foldChange, log2FoldChange, tableData: { columns: ["Percent / Fold Change", "Value"], rows: [["Percent change %", percentChange === null ? ">1.79e308%" : `${percentChange.toFixed(1)}%`], ["Fold change", foldChange === null ? ">1.79e308" : foldChange.toFixed(3)], ["log2FC", log2FoldChange.toFixed(3)]] } });
}

export function computePcfReverse(input: { baseline?: number; percentChange?: number }): Result<{ followUpValue: number; tableData: TableData }> {
  const base = input?.baseline ?? 50, pct = input?.percentChange ?? 50;
  if (!pos(base) || !Number.isFinite(pct) || pct <= -100 || pct > 1e12)
    return { ok: false, error: "Require baseline > 0 and percentChange > -100." };
  const followUpValue = base * (1 + pct / 100);
  return finiteOk({ ok: true, followUpValue, tableData: { columns: ["Percent Change Reverse", "Value"], rows: [["Follow-up value", followUpValue.toFixed(2)]] } });
}
