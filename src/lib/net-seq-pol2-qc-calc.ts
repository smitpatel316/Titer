// NET-seq chromatin Pol II IP mix, 3'-linker ligation %, and splice intermediate QC (Roadmap D4-378).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeNetIpMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; beadsUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const beadsUl = f * 25;
  const totalUl = f * 200;
  return finiteOk({ ok: true, totalUl, beadsUl, tableData: { columns: ["NET-seq Pol II IP Mix", "Volume (µL)"], rows: [["Anti-Pol II CTD Beads", beadsUl.toFixed(1)], ["MNase / Urea Chromatin Buffer", (f * 175).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeNetLinkerQc(input: { ligatedReads?: number; totalReads?: number }): Result<{ ligationPct: number; status: string; tableData: TableData }> {
  const lig = input?.ligatedReads ?? 82;
  const tot = input?.totalReads ?? 100;
  if (![lig, tot].every(Number.isFinite) || !Number.isInteger(lig) || !Number.isInteger(tot) || lig < 0 || tot <= 0 || lig > tot) {
    return { ok: false, error: "Require integer 0 <= ligatedReads <= totalReads and totalReads > 0." };
  }
  const ligationPct = (lig / tot) * 100;
  const status = ligationPct >= 70 ? "PASS (>= 70% 3'-linker ligation)" : "LOW (< 70% — check T4 RNA ligase 2)";
  return finiteOk({ ok: true, ligationPct, status, tableData: { columns: ["NET-seq Linker QC", "Value"], rows: [["Ligation %", `${ligationPct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeNetSpliceQc(input: { splicingIntermPct?: number }): Result<{ splicingIntermPct: number; status: string; tableData: TableData }> {
  const sp = input?.splicingIntermPct ?? 14;
  if (!Number.isFinite(sp) || sp < 0 || sp > 100) return { ok: false, error: "Splicing intermediate % must be finite in [0, 100]." };
  const status = sp <= 25 ? "PASS (<= 25% 5' splice-site intermediate)" : "HIGH (> 25% — filter spliceosome intermediates)";
  return finiteOk({ ok: true, splicingIntermPct: sp, status, tableData: { columns: ["NET-seq Splice QC", "Value"], rows: [["Splice intermediate %", `${sp.toFixed(1)}%`], ["Status", status]] } });
}
