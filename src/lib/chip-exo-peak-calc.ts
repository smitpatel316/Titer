// ChIP-exo lambda-exonuclease digest mix, footprint peak ratio, and background QC (Roadmap D4-356).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeExoDigestMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; exoUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const exoUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, exoUl, tableData: { columns: ["ChIP-exo λ-Exo Mix", "Volume (µL)"], rows: [["λ-Exo Buffer (10×)", (f * 5).toFixed(1)], ["λ-Exonuclease (5 U/µL)", exoUl.toFixed(1)], ["Nuclease-Free Water", (f * 43).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeExoPeakRatio(input: { peakReads?: number; bgReads?: number }): Result<{ snRatio: number; tableData: TableData }> {
  const pk = input?.peakReads ?? 120;
  const bg = input?.bgReads ?? 12;
  if (![pk, bg].every(Number.isFinite) || pk < 0 || bg <= 0) {
    return { ok: false, error: "Require peakReads >= 0 and bgReads > 0." };
  }
  const snRatio = pk / bg;
  return finiteOk({ ok: true, snRatio, tableData: { columns: ["ChIP-exo Signal/Noise", "Value"], rows: [["Peak / Background", `${snRatio.toFixed(2)}×`]] } });
}

export function computeExoBgQc(input: { fripPct?: number }): Result<{ fripPct: number; status: string; tableData: TableData }> {
  const f = input?.fripPct ?? 12;
  if (!Number.isFinite(f) || f < 0 || f > 100) return { ok: false, error: "FRiP % must be finite in [0, 100]." };
  const status = f >= 5 ? "PASS (>=5% ChIP-exo FRiP)" : "CHECK (<5% low enrichment)";
  return finiteOk({ ok: true, fripPct: f, status, tableData: { columns: ["ChIP-exo FRiP QC", "Value"], rows: [["FRiP %", `${f.toFixed(1)}%`], ["Status", status]] } });
}
