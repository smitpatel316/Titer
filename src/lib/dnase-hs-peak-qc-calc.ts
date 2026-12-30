// DNase-seq nuclei digest mix, SPOT %, and fragment ladder QC (Roadmap D4-368).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDhsDigestMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; dnaseUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const dnaseUl = f * 2;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, dnaseUl, tableData: { columns: ["DNase-seq Digest Mix", "Volume (µL)"], rows: [["DNase Digest Buffer (1×)", (f * 90).toFixed(1)], ["DNase I Working Stock", dnaseUl.toFixed(1)], ["Nuclei Suspension", (f * 8).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeDhsSpotPct(input: { hotspotReads?: number; totalReads?: number }): Result<{ spotPct: number; tableData: TableData }> {
  const hs = input?.hotspotReads ?? 42;
  const tot = input?.totalReads ?? 100;
  if (![hs, tot].every(Number.isFinite) || hs < 0 || tot <= 0 || hs > tot) {
    return { ok: false, error: "Require 0 <= hotspotReads <= totalReads and totalReads > 0." };
  }
  const spotPct = (hs / tot) * 100;
  return finiteOk({ ok: true, spotPct, tableData: { columns: ["DNase-seq SPOT", "Value"], rows: [["SPOT %", `${spotPct.toFixed(2)}%`]] } });
}

export function computeDhsLadderQc(input: { peakBp?: number }): Result<{ peakBp: number; status: string; tableData: TableData }> {
  const bp = input?.peakBp ?? 180;
  if (!Number.isFinite(bp) || bp < 30 || bp > 2000) return { ok: false, error: "Peak bp must be finite in [30, 2000] bp." };
  const status = bp >= 100 && bp <= 300 ? "PASS (100-300 bp DHS target)" : "CHECK (outside 100-300 bp window)";
  return finiteOk({ ok: true, peakBp: bp, status, tableData: { columns: ["DNase-seq Ladder QC", "Value"], rows: [["Peak size (bp)", bp.toFixed(0)], ["Status", status]] } });
}
