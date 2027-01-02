// SITE-seq cell-free Cas9 RNP titration mix, enrichment fold QC, and cleavage reproducibility % QC (Roadmap D4-404).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSitRnpMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; rnpUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const rnpUl = f * 5;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, rnpUl, tableData: { columns: ["SITE-seq Cas9 Titration Mix", "Volume (µL)"], rows: [["Cas9:sgRNA RNP Titration (4-256 nM)", rnpUl.toFixed(1)], ["10× Cleavage Buffer", (f * 5).toFixed(1)], ["High-MW gDNA (2 µg) + Water", (f * 40).toFixed(1)], ["Total Reaction Volume", totalUl.toFixed(1)]] } });
}

export function computeSitEnrichQc(input: { enrichFold?: number }): Result<{ enrichFold: number; status: string; tableData: TableData }> {
  const fold = input?.enrichFold ?? 15;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "Enrichment fold must be finite in [0, 1000]." };
  const status = fold >= 8 ? "PASS (>= 8x selective biotinylated-adapter enrichment)" : "LOW (< 8x — check dA-tailing & streptavidin capture)";
  return finiteOk({ ok: true, enrichFold: fold, status, tableData: { columns: ["SITE-seq Enrichment QC", "Value"], rows: [["Selective capture fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}

export function computeSitReproQc(input: { reproPct?: number }): Result<{ reproPct: number; status: string; tableData: TableData }> {
  const pct = input?.reproPct ?? 86;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Reproducibility % must be finite in [0, 100]." };
  const status = pct >= 75 ? "PASS (>= 75% cleavage-site overlap across technical replicates)" : "LOW (< 75% — inspect RNP titration curve consistency)";
  return finiteOk({ ok: true, reproPct: pct, status, tableData: { columns: ["SITE-seq Reproducibility QC", "Value"], rows: [["Replicate site overlap (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
