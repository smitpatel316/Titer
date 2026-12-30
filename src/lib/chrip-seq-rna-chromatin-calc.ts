// ChIRP-seq RNA-chromatin planner (Roadmap D4-290).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeChirpProbeTiling(input: { rnaLengthNt: number; spacingNt?: number }): Result<{ totalProbes: number; evenPool: number; oddPool: number; tableData: TableData }> {
  const len = input?.rnaLengthNt; const spacing = input?.spacingNt ?? 100;
  if (![len, spacing].every(Number.isFinite) || !Number.isInteger(len) || !Number.isInteger(spacing) || len < 20 || spacing < 20) return { ok: false, error: "Require integer RNA length >= 20 nt and spacing >= 20 nt." };
  const totalProbes = Math.max(1, Math.floor(len / spacing));
  const oddPool = Math.ceil(totalProbes / 2); const evenPool = Math.floor(totalProbes / 2);
  const tableData: TableData = { columns: ["ChIRP Probe Tiling", "Count"], rows: [["Total 20-mer Probes", String(totalProbes)], ["Odd / Even Pools", `${oddPool} / ${evenPool}`]] };
  return finiteOk({ ok: true, totalProbes, evenPool, oddPool, tableData });
}
export function computeChirpEvenOddQc(input: { sharedPeaks: number; evenPeaks: number; oddPeaks: number }): Result<{ jaccardPct: number; qcTier: string; tableData: TableData }> {
  const { sharedPeaks, evenPeaks, oddPeaks } = input ?? {};
  if (![sharedPeaks, evenPeaks, oddPeaks].every(Number.isFinite) || ![sharedPeaks, evenPeaks, oddPeaks].every(Number.isInteger) || sharedPeaks < 0 || evenPeaks < sharedPeaks || oddPeaks < sharedPeaks) {
    return { ok: false, error: "Require 0 <= sharedPeaks <= min(evenPeaks, oddPeaks)." };
  }
  const union = evenPeaks + oddPeaks - sharedPeaks;
  const jaccardPct = union > 0 ? (sharedPeaks / union) * 100 : 0;
  const qcTier = jaccardPct >= 40 ? "Strong Overlap" : jaccardPct >= 20 ? "Moderate" : "Low Overlap";
  const tableData: TableData = { columns: ["ChIRP Even/Odd QC", "Value"], rows: [["Jaccard Overlap", `${jaccardPct.toFixed(1)}%`], ["Tier", qcTier]] };
  return finiteOk({ ok: true, jaccardPct, qcTier, tableData });
}
export function computeChirpCrosslinkMix(input: { suspensionMl: number; targetPct?: number; stockPct?: number }): Result<{ stockMl: number; tableData: TableData }> {
  const sus = input?.suspensionMl; const tgt = input?.targetPct ?? 1; const stk = input?.stockPct ?? 25;
  if (![sus, tgt, stk].every(Number.isFinite) || sus <= 0 || tgt <= 0 || stk <= tgt) return { ok: false, error: "Require positive volumes and stock% > target%." };
  const stockMl = (sus * tgt) / (stk - tgt);
  const tableData: TableData = { columns: ["Glutaraldehyde Crosslink", "Volume"], rows: [["Stock Volume", `${stockMl.toFixed(2)} mL`], ["Final Conc.", `${tgt}%`]] };
  return finiteOk({ ok: true, stockMl, tableData });
}
