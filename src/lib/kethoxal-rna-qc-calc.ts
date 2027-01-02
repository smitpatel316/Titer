// Kethoxal-seq N3-kethoxal G-probing mix, DBCO-biotin capture %, and ssG enrichment QC (Roadmap D4-390).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeKetProbeMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; kethoxalUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const kethoxalUl = f * 10;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, kethoxalUl, tableData: { columns: ["Kethoxal-seq Probing Mix", "Volume (µL)"], rows: [["100 mM N3-Kethoxal (10 mM final)", kethoxalUl.toFixed(1)], ["1× PBS + Borate Stabilization Buffer", (f * 90).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeKetClickQc(input: { capturedNg?: number; inputNg?: number }): Result<{ capturePct: number; status: string; tableData: TableData }> {
  const cap = input?.capturedNg ?? 12;
  const inp = input?.inputNg ?? 100;
  if (![cap, inp].every(Number.isFinite) || cap < 0 || inp <= 0 || cap > inp) {
    return { ok: false, error: "Require 0 <= capturedNg <= inputNg and inputNg > 0." };
  }
  const capturePct = (cap / inp) * 100;
  const status = capturePct >= 5 && capturePct <= 30 ? "PASS (5-30% DBCO-biotin capture yield)" : "CHECK (outside 5-30% optimal Keth-seq capture)";
  return finiteOk({ ok: true, capturePct, status, tableData: { columns: ["Kethoxal-seq Capture QC", "Value"], rows: [["Capture %", `${capturePct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeKetSsgQc(input: { gEnrichFold?: number }): Result<{ gEnrichFold: number; status: string; tableData: TableData }> {
  const fold = input?.gEnrichFold ?? 3.5;
  if (!Number.isFinite(fold) || fold < 0 || fold > 100) return { ok: false, error: "ssG enrichment fold must be finite in [0, 100]." };
  const status = fold >= 2 ? "PASS (>= 2x single-stranded G enrichment)" : "LOW (< 2x — check N3-kethoxal borate stabilization)";
  return finiteOk({ ok: true, gEnrichFold: fold, status, tableData: { columns: ["Kethoxal-seq ssG QC", "Value"], rows: [["ssG enrichment", `${fold.toFixed(2)}x`], ["Status", status]] } });
}
