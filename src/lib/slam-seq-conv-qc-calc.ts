// SLAM-seq IAA alkylation mix, T>C conversion rate % QC, and background mismatch QC (Roadmap D4-380).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSlmIaaMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; iaaUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const iaaUl = f * 5;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, iaaUl, tableData: { columns: ["SLAM-seq IAA Alkylation Mix", "Volume (µL)"], rows: [["100 mM Iodoacetamide (in EtOH)", iaaUl.toFixed(1)], ["DMSO (50% final)", (f * 25).toFixed(1)], ["500 mM NaPO4 pH 8.0 + RNA", (f * 20).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeSlmTcQc(input: { tcRatePct?: number }): Result<{ tcRatePct: number; status: string; tableData: TableData }> {
  const tc = input?.tcRatePct ?? 2.8;
  if (!Number.isFinite(tc) || tc < 0 || tc > 100) return { ok: false, error: "T>C conversion % must be finite in [0, 100]." };
  const status = tc >= 1.5 && tc <= 10 ? "PASS (1.5-10% optimal 4sU T>C rate)" : tc < 1.5 ? "LOW (< 1.5% — increase 4sU dose / check IAA)" : "HIGH (> 10% — check cytotoxicity / over-labeling)";
  return finiteOk({ ok: true, tcRatePct: tc, status, tableData: { columns: ["SLAM-seq T>C QC", "Value"], rows: [["T>C conversion %", `${tc.toFixed(2)}%`], ["Status", status]] } });
}

export function computeSlmBgQc(input: { nonTcRatePct?: number }): Result<{ nonTcRatePct: number; status: string; tableData: TableData }> {
  const bg = input?.nonTcRatePct ?? 0.08;
  if (!Number.isFinite(bg) || bg < 0 || bg > 20) return { ok: false, error: "Background mismatch % must be finite in [0, 20]." };
  const status = bg <= 0.2 ? "PASS (<= 0.2% background mismatch)" : "HIGH (> 0.2% — inspect base-calling / SNP masking)";
  return finiteOk({ ok: true, nonTcRatePct: bg, status, tableData: { columns: ["SLAM-seq Background QC", "Value"], rows: [["Non-T>C mismatch %", `${bg.toFixed(3)}%`], ["Status", status]] } });
}
