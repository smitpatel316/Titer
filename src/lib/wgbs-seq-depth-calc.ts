// WGBS coverage depth, deduplication & lambda QC calculator (Roadmap D4-312).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeWgbsReadsNeeded(input: { genomeGb?: number; targetCov?: number; readLenBp?: number; paired?: boolean }): Result<{ readPairsM: number; tableData: TableData }> {
  const gb = input?.genomeGb ?? 3.1; const cov = input?.targetCov ?? 30; const len = input?.readLenBp ?? 150; const pe = input?.paired ?? true;
  if (![gb, cov, len].every(Number.isFinite) || gb <= 0 || cov <= 0 || len <= 0) return { ok: false, error: "Genome size, coverage, and read length must be > 0." };
  const readPairsM = (gb * 1e9 * cov) / (len * (pe ? 2 : 1)) / 1e6;
  return finiteOk({ ok: true, readPairsM, tableData: { columns: ["WGBS Depth Plan", "Value"], rows: [[pe ? "Read Pairs Needed" : "Reads Needed", `${readPairsM.toFixed(1)} M`], ["Target", `${cov}× on ${gb} Gb`]] } });
}

export function computeWgbsDupEff(input: { rawCov: number; dupRatePct: number }): Result<{ effCov: number; tableData: TableData }> {
  const raw = input?.rawCov; const dup = input?.dupRatePct;
  if (![raw, dup].every(Number.isFinite) || raw <= 0 || dup < 0 || dup >= 100) return { ok: false, error: "Require rawCov > 0 and 0 <= dupRatePct < 100." };
  const effCov = raw * (1 - dup / 100);
  return finiteOk({ ok: true, effCov, tableData: { columns: ["WGBS Effective Cov", "Value"], rows: [["Deduplicated Cov", `${effCov.toFixed(1)}×`]] } });
}

export function computeWgbsLambdaQc(input: { unmethConvertedPct: number }): Result<{ pass: boolean; unmethConvertedPct: number; tableData: TableData }> {
  const p = input?.unmethConvertedPct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Conversion % must be within [0, 100]." };
  const pass = p >= 99;
  return finiteOk({ ok: true, pass, unmethConvertedPct: p, tableData: { columns: ["WGBS Lambda QC", "Value"], rows: [["Unmeth Converted", `${p.toFixed(2)}% (${pass ? "PASS >=99%" : "FAIL <99%"})`]] } });
}
