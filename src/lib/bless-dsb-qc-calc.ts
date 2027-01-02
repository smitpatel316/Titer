// BLESS DNA DSB blunting/linker mix, streptavidin capture fold QC, and DSB SNR QC (Roadmap D4-394).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBlsBluntMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; t4PolUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const t4PolUl = f * 3;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, t4PolUl, tableData: { columns: ["BLESS DSB Blunting Mix", "Volume (µL)"], rows: [["10× Blunting Buffer + dNTPs", (f * 20).toFixed(1)], ["T4 DNA Polymerase + T4 PNK", t4PolUl.toFixed(1)], ["Fixed Nuclei + Water", (f * 77).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeBlsCapQc(input: { enrichFold?: number }): Result<{ enrichFold: number; status: string; tableData: TableData }> {
  const fold = input?.enrichFold ?? 18;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "Enrichment fold must be finite in [0, 1000]." };
  const status = fold >= 10 ? "PASS (>= 10x streptavidin DSB capture)" : "LOW (< 10x — check proximal biotin-linker ligation)";
  return finiteOk({ ok: true, enrichFold: fold, status, tableData: { columns: ["BLESS Capture QC", "Value"], rows: [["Streptavidin fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}

export function computeBlsSnrQc(input: { dsbSnr?: number }): Result<{ dsbSnr: number; status: string; tableData: TableData }> {
  const snr = input?.dsbSnr ?? 8.5;
  if (!Number.isFinite(snr) || snr < 0 || snr > 1000) return { ok: false, error: "DSB SNR must be finite in [0, 1000]." };
  const status = snr >= 5 ? "PASS (>= 5 DSB signal-to-background)" : "LOW (< 5 — check fixation & background shearing)";
  return finiteOk({ ok: true, dsbSnr: snr, status, tableData: { columns: ["BLESS DSB SNR QC", "Value"], rows: [["DSB SNR", snr.toFixed(2)], ["Status", status]] } });
}
