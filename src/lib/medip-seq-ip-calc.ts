// MeDIP-seq methylated DNA IP & QC calculator (Roadmap D4-302).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMedipAbMix(input: { dnaUg: number; abUgPerUgDna?: number; abStockMgMl?: number }): Result<{ abUg: number; abUl: number; tableData: TableData }> {
  const dna = input?.dnaUg; const ratio = input?.abUgPerUgDna ?? 1; const stk = input?.abStockMgMl ?? 1;
  if (![dna, ratio, stk].every(Number.isFinite) || dna <= 0 || ratio <= 0 || stk <= 0) return { ok: false, error: "All inputs must be > 0." };
  const abUg = dna * ratio; const abUl = abUg / stk;
  return finiteOk({ ok: true, abUg, abUl, tableData: { columns: ["MeDIP-seq 5mC Ab", "Value"], rows: [["Antibody Mass", `${abUg.toFixed(1)} µg`], ["Stock Volume", `${abUl.toFixed(1)} µL`]] } });
}

export function computeMedipSpikeEnrichment(input: { methRecoveryPct: number; unmethRecoveryPct: number }): Result<{ foldSpecificity: number; tableData: TableData }> {
  const m = input?.methRecoveryPct; const u = input?.unmethRecoveryPct;
  if (![m, u].every(Number.isFinite) || m < 0 || u <= 0) return { ok: false, error: "Require methRecoveryPct >= 0 and unmethRecoveryPct > 0." };
  const foldSpecificity = m / u;
  return finiteOk({ ok: true, foldSpecificity, tableData: { columns: ["MeDIP-seq Specificity", "Value"], rows: [["5mC / Unmeth Fold", `${foldSpecificity.toFixed(1)}×`]] } });
}

export function computeMedipAdapterMolar(input: { dnaNg: number; fragBp?: number; molarRatio?: number }): Result<{ pmolDna: number; pmolAdapter: number; tableData: TableData }> {
  const ng = input?.dnaNg; const bp = input?.fragBp ?? 300; const ratio = input?.molarRatio ?? 10;
  if (![ng, bp, ratio].every(Number.isFinite) || ng <= 0 || bp <= 0 || ratio <= 0) return { ok: false, error: "All molar inputs must be > 0." };
  const pmolDna = (ng * 1000) / (bp * 650);
  const pmolAdapter = pmolDna * ratio;
  return finiteOk({ ok: true, pmolDna, pmolAdapter, tableData: { columns: ["MeDIP-seq Adapter Molarity", "Value"], rows: [["DNA Insert", `${pmolDna.toFixed(3)} pmol`], [`Adapter (${ratio}×)`, `${pmolAdapter.toFixed(2)} pmol`]] } });
}
