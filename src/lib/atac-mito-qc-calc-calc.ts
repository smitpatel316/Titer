// ATAC-seq Tn5 transposition mix, mitochondrial read % QC, and TSS enrichment QC (Roadmap D4-370).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAtmTn5Mix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; tn5Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const tn5Ul = f * 2.5;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, tn5Ul, tableData: { columns: ["ATAC-seq Tn5 Mix", "Volume (µL)"], rows: [["2× TD Buffer", (f * 25).toFixed(1)], ["Tn5 Transposase", tn5Ul.toFixed(1)], ["PBS / Digitonin / Tween / Water", (f * 22.5).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeAtmMitoPct(input: { mitoReads?: number; totalReads?: number }): Result<{ mitoPct: number; status: string; tableData: TableData }> {
  const mito = input?.mitoReads ?? 12;
  const tot = input?.totalReads ?? 100;
  if (![mito, tot].every(Number.isFinite) || mito < 0 || tot <= 0 || mito > tot) {
    return { ok: false, error: "Require 0 <= mitoReads <= totalReads and totalReads > 0." };
  }
  const mitoPct = (mito / tot) * 100;
  const status = mitoPct < 20 ? "PASS (< 20% mitochondrial reads)" : "HIGH (>= 20% mito — optimize Omni-ATAC lysis)";
  return finiteOk({ ok: true, mitoPct, status, tableData: { columns: ["ATAC-seq Mito QC", "Value"], rows: [["Mito %", `${mitoPct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeAtmTssQc(input: { tssScore?: number }): Result<{ tssScore: number; status: string; tableData: TableData }> {
  const tss = input?.tssScore ?? 9.5;
  if (!Number.isFinite(tss) || tss < 0 || tss > 100) return { ok: false, error: "TSS enrichment score must be finite in [0, 100]." };
  const status = tss >= 7 ? "PASS (ENCODE ideal >= 7)" : tss >= 5 ? "ACCEPTABLE (5-7)" : "LOW (< 5, check library quality)";
  return finiteOk({ ok: true, tssScore: tss, status, tableData: { columns: ["ATAC-seq TSS QC", "Value"], rows: [["TSS enrichment", tss.toFixed(2)], ["Status", status]] } });
}
