// DISCOVER-seq MRE11 ChIP-seq IP mix, MRE11 peak fold-enrichment QC, and BLENDER score QC (Roadmap D4-402).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDisChipMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; abUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const abUl = f * 5;
  const totalUl = f * 500;
  return finiteOk({ ok: true, totalUl, abUl, tableData: { columns: ["DISCOVER-seq MRE11 ChIP Mix", "Volume (µL)"], rows: [["Anti-MRE11 Antibody (5 µg)", abUl.toFixed(1)], ["Protein A/G Dynabeads", (f * 50).toFixed(1)], ["Sheared Chromatin + RIPA Buffer", (f * 445).toFixed(1)], ["Total IP Volume", totalUl.toFixed(1)]] } });
}

export function computeDisEnrichQc(input: { enrichFold?: number }): Result<{ enrichFold: number; status: string; tableData: TableData }> {
  const fold = input?.enrichFold ?? 12;
  if (!Number.isFinite(fold) || fold < 0 || fold > 500) return { ok: false, error: "MRE11 enrichment fold must be finite in [0, 500]." };
  const status = fold >= 5 ? "PASS (>= 5x MRE11 on-target ChIP enrichment)" : "LOW (< 5x — check 12 h post-nucleofection fixation timing)";
  return finiteOk({ ok: true, enrichFold: fold, status, tableData: { columns: ["DISCOVER-seq Enrichment QC", "Value"], rows: [["MRE11 ChIP fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}

export function computeDisBlenderQc(input: { blenderScore?: number }): Result<{ blenderScore: number; status: string; tableData: TableData }> {
  const score = input?.blenderScore ?? 15;
  if (!Number.isFinite(score) || score < 0 || score > 500) return { ok: false, error: "BLENDER score must be finite in [0, 500]." };
  const status = score >= 4 ? "PASS (>= 4 BLENDER off-target discovery threshold)" : "LOW (< 4 — check MRE11 strand-asymmetry read coverage)";
  return finiteOk({ ok: true, blenderScore: score, status, tableData: { columns: ["DISCOVER-seq BLENDER QC", "Value"], rows: [["BLENDER score", score.toFixed(1)], ["Status", status]] } });
}
