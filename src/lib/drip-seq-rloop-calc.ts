// DRIP-seq R-loop IP & QC calculator (Roadmap D4-300).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDripIpMix(input: { dnaUg: number; s96UgPerUgDna?: number; s96StockMgMl?: number }): Result<{ antibodyUg: number; antibodyUl: number; tableData: TableData }> {
  const dna = input?.dnaUg; const ratio = input?.s96UgPerUgDna ?? 1; const stk = input?.s96StockMgMl ?? 1;
  if (![dna, ratio, stk].every(Number.isFinite) || dna <= 0 || ratio <= 0 || stk <= 0) return { ok: false, error: "DNA mass, antibody ratio, and stock concentration must be > 0." };
  const antibodyUg = dna * ratio;
  const antibodyUl = antibodyUg / stk;
  return finiteOk({ ok: true, antibodyUg, antibodyUl, tableData: { columns: ["DRIP-seq S9.6 IP Mix", "Value"], rows: [["S9.6 Antibody Mass", `${antibodyUg.toFixed(1)} µg`], ["S9.6 Stock Volume", `${antibodyUl.toFixed(1)} µL`]] } });
}

export function computeDripRnasehEnrichment(input: { ipPctInput: number; rnasehPctInput: number }): Result<{ foldEnrichment: number; tableData: TableData }> {
  const ip = input?.ipPctInput; const rh = input?.rnasehPctInput;
  if (![ip, rh].every(Number.isFinite) || ip < 0 || rh <= 0) return { ok: false, error: "Require ipPctInput >= 0 and rnasehPctInput > 0." };
  const foldEnrichment = ip / rh;
  return finiteOk({ ok: true, foldEnrichment, tableData: { columns: ["DRIP-seq RNase H QC", "Value"], rows: [["Fold Enrichment (IP / RNaseH)", `${foldEnrichment.toFixed(2)}×`]] } });
}

export function computeDripGcSkew(input: { gCount: number; cCount: number }): Result<{ gcSkew: number; tableData: TableData }> {
  const g = input?.gCount; const c = input?.cCount;
  if (![g, c].every(Number.isFinite) || g < 0 || c < 0 || g + c <= 0) return { ok: false, error: "Require non-negative G and C counts with G + C > 0." };
  const mx = Math.max(g, c);
  const gcSkew = (g / mx - c / mx) / (g / mx + c / mx);
  return finiteOk({ ok: true, gcSkew, tableData: { columns: ["DRIP-seq GC-Skew", "Value"], rows: [["(G - C) / (G + C)", gcSkew.toFixed(4)]] } });
}
