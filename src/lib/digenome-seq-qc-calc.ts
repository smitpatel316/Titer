// Digenome-seq in vitro Cas9 cleavage digest mix, WGS depth QC, and DNA cleavage score QC (Roadmap D4-398).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDigCleaveMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; cas9Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const cas9Ul = f * 10;
  const totalUl = f * 1000;
  return finiteOk({ ok: true, totalUl, cas9Ul, tableData: { columns: ["Digenome-seq Digest Mix", "Volume (µL)"], rows: [["10× Cas9 Cleavage Buffer", (f * 100).toFixed(1)], ["Cas9 Protein + sgRNA RNP (100 nM)", cas9Ul.toFixed(1)], ["Purified gDNA (8 µg) + Water", (f * 890).toFixed(1)], ["Total Digest Volume", totalUl.toFixed(1)]] } });
}

export function computeDigDepthQc(input: { wgsDepthX?: number }): Result<{ wgsDepthX: number; status: string; tableData: TableData }> {
  const depth = input?.wgsDepthX ?? 40;
  if (!Number.isFinite(depth) || depth < 0 || depth > 500) return { ok: false, error: "WGS depth must be finite in [0, 500]x." };
  const status = depth >= 30 ? "PASS (>= 30x WGS depth for uniform cleavage ends)" : "LOW (< 30x — increase WGS sequencing coverage)";
  return finiteOk({ ok: true, wgsDepthX: depth, status, tableData: { columns: ["Digenome-seq Depth QC", "Value"], rows: [["Mean WGS depth", `${depth.toFixed(1)}x`], ["Status", status]] } });
}

export function computeDigScoreQc(input: { cleavageScore?: number }): Result<{ cleavageScore: number; status: string; tableData: TableData }> {
  const score = input?.cleavageScore ?? 12.5;
  if (!Number.isFinite(score) || score < 0 || score > 500) return { ok: false, error: "Cleavage score must be finite in [0, 500]." };
  const status = score >= 2.5 ? "PASS (>= 2.5 Digenome cleavage score threshold)" : "BELOW CUTOFF (< 2.5 — verify in vitro RNP activity)";
  return finiteOk({ ok: true, cleavageScore: score, status, tableData: { columns: ["Digenome-seq Score QC", "Value"], rows: [["DNA cleavage score", score.toFixed(2)], ["Status", status]] } });
}
