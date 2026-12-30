// FAIRE-seq phenol-chloroform mix, open/input enrichment, and crosslinking QC (Roadmap D4-366).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeFairePcMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; pciUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const pciUl = f * 300;
  const totalUl = f * 600;
  return finiteOk({ ok: true, totalUl, pciUl, tableData: { columns: ["FAIRE-seq PCI Mix", "Volume (µL)"], rows: [["Phenol:Chloroform:IAA", pciUl.toFixed(1)], ["Sonicated Lysate", (f * 300).toFixed(1)], ["Total Extraction", totalUl.toFixed(1)]] } });
}

export function computeFaireEnrichRatio(input: { openSignal?: number; inputSignal?: number }): Result<{ ratio: number; tableData: TableData }> {
  const op = input?.openSignal ?? 12;
  const inp = input?.inputSignal ?? 2;
  if (![op, inp].every(Number.isFinite) || op < 0 || inp <= 0) {
    return { ok: false, error: "Require openSignal >= 0 and inputSignal > 0." };
  }
  const ratio = op / inp;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["FAIRE Enrichment", "Value"], rows: [["Open / Input Ratio", `${ratio.toFixed(2)}×`]] } });
}

export function computeFaireXlinkQc(input: { minCrosslink?: number }): Result<{ minCrosslink: number; status: string; tableData: TableData }> {
  const m = input?.minCrosslink ?? 5;
  if (!Number.isFinite(m) || m <= 0 || m > 60) return { ok: false, error: "Crosslinking time must be finite in (0, 60] min." };
  const status = m >= 5 && m <= 10 ? "PASS (5-10 min 1% formaldehyde)" : "CHECK (outside 5-10 min window)";
  return finiteOk({ ok: true, minCrosslink: m, status, tableData: { columns: ["FAIRE Crosslink QC", "Value"], rows: [["Time (min)", m.toFixed(1)], ["Status", status]] } });
}
