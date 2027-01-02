// sBLISS suspension DSB T7-promoter linker mix, IVT RNA yield QC, and UMI deduplication QC (Roadmap D4-406).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSblLinkMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; linkerUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const linkerUl = f * 4;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, linkerUl, tableData: { columns: ["sBLISS Linker Ligation Mix", "Volume (µL)"], rows: [["10 µM sBLISS T7-RA5-UMI Linker", linkerUl.toFixed(1)], ["T4 DNA Ligase + ATP + BSA", (f * 16).toFixed(1)], ["Blunted Suspension Nuclei + Buffer", (f * 80).toFixed(1)], ["Total Ligation Mix", totalUl.toFixed(1)]] } });
}

export function computeSblIvtQc(input: { rnaYieldNg?: number }): Result<{ rnaYieldNg: number; status: string; tableData: TableData }> {
  const ng = input?.rnaYieldNg ?? 1200;
  if (!Number.isFinite(ng) || ng < 0 || ng > 50000) return { ok: false, error: "IVT RNA yield must be finite in [0, 50000] ng." };
  const status = ng >= 500 ? "PASS (>= 500 ng T7 IVT amplified RNA)" : "LOW (< 500 ng — check T7 promoter ligation & RNase-free handling)";
  return finiteOk({ ok: true, rnaYieldNg: ng, status, tableData: { columns: ["sBLISS IVT Yield QC", "Value"], rows: [["IVT RNA yield (ng)", ng.toFixed(1)], ["Status", status]] } });
}

export function computeSblUmiQc(input: { uniqueUmiPct?: number }): Result<{ uniqueUmiPct: number; status: string; tableData: TableData }> {
  const pct = input?.uniqueUmiPct ?? 54;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Unique UMI % must be finite in [0, 100]." };
  const status = pct >= 30 ? "PASS (>= 30% unique DSB UMI complexity)" : "LOW (< 30% — reduce PCR cycles or increase input nuclei)";
  return finiteOk({ ok: true, uniqueUmiPct: pct, status, tableData: { columns: ["sBLISS UMI QC", "Value"], rows: [["Unique DSB UMIs (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
