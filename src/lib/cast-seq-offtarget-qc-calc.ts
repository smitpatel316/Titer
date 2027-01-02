// CAST-Seq decoy-oligo LM-PCR mix, translocation hotspot fold QC, and aberration sensitivity QC (Roadmap D4-418).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCstLmpcrMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; decoyUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? NaN;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const decoyUl = f * 2.5;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, decoyUl, tableData: { columns: ["CAST-Seq Decoy LM-PCR Mix", "Volume (µL)"], rows: [["Decoy-Primer Blocking Oligos", decoyUl.toFixed(1)], ["2× Q5 High-Fidelity Master Mix", (f * 25).toFixed(1)], ["Bait Primer + Linker-Ligated gDNA + Water", (f * 22.5).toFixed(1)], ["Total LM-PCR Volume", totalUl.toFixed(1)]] } });
}

export function computeCstHotQc(input: { hotspotFold?: number }): Result<{ hotspotFold: number; status: string; tableData: TableData }> {
  const fold = input?.hotspotFold ?? NaN;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "Hotspot fold must be finite in [0, 1000]." };
  const status = fold >= 10 ? "PASS (>= 10x translocation hotspot enrichment over untreated)" : "LOW (< 10x — verify decoy-oligo suppression of unedited alleles)";
  return finiteOk({ ok: true, hotspotFold: fold, status, tableData: { columns: ["CAST-Seq Hotspot QC", "Value"], rows: [["Translocation hotspot fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}

export function computeCstSensQc(input: { limitDetectPct?: number }): Result<{ limitDetectPct: number; status: string; tableData: TableData }> {
  const lod = input?.limitDetectPct ?? NaN;
  if (!Number.isFinite(lod) || lod < 0.001 || lod > 100) return { ok: false, error: "Detection limit % must be finite in [0.001, 100]." };
  const status = lod <= 0.1 ? "PASS (<= 0.1% chromosomal aberration LoD achieved)" : "LOW SENSITIVITY (> 0.1% — increase input genome equivalents >= 500 ng)";
  return finiteOk({ ok: true, limitDetectPct: lod, status, tableData: { columns: ["CAST-Seq Sensitivity QC", "Value"], rows: [["Aberration LoD (%)", `${lod.toFixed(3)}%`], ["Status", status]] } });
}
