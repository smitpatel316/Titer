// CIRCLE-seq circularization mix, exonuclease linear-DNA removal QC, and cleavage enrichment QC (Roadmap D4-400).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCirLigMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; t4LigUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const t4LigUl = f * 4;
  const totalUl = f * 200;
  return finiteOk({ ok: true, totalUl, t4LigUl, tableData: { columns: ["CIRCLE-seq Circularization Mix", "Volume (µL)"], rows: [["10× T4 DNA Ligase Buffer", (f * 20).toFixed(1)], ["T4 DNA Ligase (400 U/µL)", t4LigUl.toFixed(1)], ["Diluted Stem-Loop Adapter DNA + Water", (f * 176).toFixed(1)], ["Total Circularization Mix", totalUl.toFixed(1)]] } });
}

export function computeCirExoQc(input: { removalPct?: number }): Result<{ removalPct: number; status: string; tableData: TableData }> {
  const pct = input?.removalPct ?? 95;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Linear-DNA removal % must be finite in [0, 100]." };
  const status = pct >= 90 ? "PASS (>= 90% linear DNA degraded by Plasmid-Safe DNase)" : "LOW (< 90% — extend exonuclease digestion to cut background)";
  return finiteOk({ ok: true, removalPct: pct, status, tableData: { columns: ["CIRCLE-seq Exonuclease QC", "Value"], rows: [["Linear DNA removal (%)", `${String(pct)}%`], ["Status", status]] } });
}

export function computeCirEnrichQc(input: { enrichFold?: number }): Result<{ enrichFold: number; status: string; tableData: TableData }> {
  const fold = input?.enrichFold ?? 24;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "Enrichment fold must be finite in [0, 1000]." };
  const status = fold >= 10 ? "PASS (>= 10x Cas9 linearized circle enrichment)" : "LOW (< 10x — verify Cas9 RNP cleavage & adapter ligation)";
  return finiteOk({ ok: true, enrichFold: fold, status, tableData: { columns: ["CIRCLE-seq Enrichment QC", "Value"], rows: [["On-target cleavage fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}
