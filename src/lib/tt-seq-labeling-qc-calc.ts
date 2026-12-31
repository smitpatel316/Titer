// TT-seq 4sU pulse-labeling mix, biotin-HPDP capture %, and intron/exon QC (Roadmap D4-376).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTts4suMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; fourSuUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const fourSuUl = f * 5;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, fourSuUl, tableData: { columns: ["TT-seq 4sU Labeling Mix", "Volume (µL)"], rows: [["4sU Stock (10 mM for 500 µM pulse)", fourSuUl.toFixed(1)], ["Pre-warmed Media / Buffer", (f * 95).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeTtsCaptureQc(input: { capturedNg?: number; inputNg?: number }): Result<{ capturePct: number; status: string; tableData: TableData }> {
  const cap = input?.capturedNg ?? 4;
  const inp = input?.inputNg ?? 100;
  if (![cap, inp].every(Number.isFinite) || cap < 0 || inp <= 0 || cap > inp) {
    return { ok: false, error: "Require 0 <= capturedNg <= inputNg and inputNg > 0." };
  }
  const capturePct = (cap / inp) * 100;
  const status = capturePct >= 1 && capturePct <= 10 ? "PASS (1-10% nascent 4sU yield)" : "CHECK (outside 1-10% nascent yield)";
  return finiteOk({ ok: true, capturePct, status, tableData: { columns: ["TT-seq Capture QC", "Value"], rows: [["Capture %", `${capturePct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeTtsIntronQc(input: { intronReads?: number; exonReads?: number }): Result<{ intronExonRatio: number; status: string; tableData: TableData }> {
  const intr = input?.intronReads ?? 60;
  const exon = input?.exonReads ?? 100;
  if (![intr, exon].every(Number.isFinite) || !Number.isInteger(intr) || !Number.isInteger(exon) || intr < 0 || exon <= 0) {
    return { ok: false, error: "Require integer intronReads >= 0 and exonReads > 0." };
  }
  const intronExonRatio = intr / exon;
  const status = intronExonRatio >= 0.5 ? "PASS (>= 0.5 nascent intronic enrichment)" : "LOW (< 0.5 — check mature RNA carryover)";
  return finiteOk({ ok: true, intronExonRatio, status, tableData: { columns: ["TT-seq Intron/Exon QC", "Value"], rows: [["Intron/Exon ratio", intronExonRatio.toFixed(2)], ["Status", status]] } });
}
