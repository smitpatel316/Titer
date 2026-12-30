// icSHAPE NAI-N3 RNA probing mix, click-biotin enrichment QC, and RT-stop SNR QC (Roadmap D4-382).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIcsNaiMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; naiUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const naiUl = f * 10;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, naiUl, tableData: { columns: ["icSHAPE NAI-N3 Probing Mix", "Volume (µL)"], rows: [["1 M NAI-N3 (100 mM final)", naiUl.toFixed(1)], ["PBS / Cell Suspension Buffer", (f * 90).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeIcsClickQc(input: { capturedNg?: number; inputNg?: number }): Result<{ capturePct: number; status: string; tableData: TableData }> {
  const cap = input?.capturedNg ?? 18;
  const inp = input?.inputNg ?? 100;
  if (![cap, inp].every(Number.isFinite) || cap < 0 || inp <= 0 || cap > inp) {
    return { ok: false, error: "Require 0 <= capturedNg <= inputNg and inputNg > 0." };
  }
  const capturePct = (cap / inp) * 100;
  const status = capturePct >= 10 && capturePct <= 40 ? "PASS (10-40% DIBO-biotin enrichment)" : "CHECK (outside 10-40% optimal icSHAPE capture)";
  return finiteOk({ ok: true, capturePct, status, tableData: { columns: ["icSHAPE Click-Biotin QC", "Value"], rows: [["Captured %", `${capturePct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeIcsRtStopQc(input: { rtStopSnr?: number }): Result<{ rtStopSnr: number; status: string; tableData: TableData }> {
  const snr = input?.rtStopSnr ?? 3.4;
  if (!Number.isFinite(snr) || snr < 0 || snr > 100) return { ok: false, error: "RT-stop SNR must be finite in [0, 100]." };
  const status = snr >= 2 ? "PASS (NAI-N3 / DMSO RT-stop SNR >= 2)" : "LOW (< 2 — check NAI-N3 reactivity)";
  return finiteOk({ ok: true, rtStopSnr: snr, status, tableData: { columns: ["icSHAPE RT-Stop SNR QC", "Value"], rows: [["RT-stop SNR", snr.toFixed(2)], ["Status", status]] } });
}
