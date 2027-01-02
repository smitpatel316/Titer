// hiCLIP RBP-duplex linker ligation mix, hybrid chimeric read % QC, and UV enrichment QC (Roadmap D4-392).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeHicLigMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; ligaseUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const ligaseUl = f * 2;
  const totalUl = f * 20;
  return finiteOk({ ok: true, totalUl, ligaseUl, tableData: { columns: ["hiCLIP Proximity Ligation Mix", "Volume (µL)"], rows: [["10× T4 RNA Ligase Buffer + PEG", (f * 6).toFixed(1)], ["T4 RNA Ligase 1 + Adapter B", ligaseUl.toFixed(1)], ["RNasin + Nuclease-free Water", (f * 12).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeHicHybQc(input: { hybridPct?: number }): Result<{ hybridPct: number; status: string; tableData: TableData }> {
  const pct = input?.hybridPct ?? 2.8;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Hybrid read % must be finite in [0, 100]." };
  const status = pct >= 1 ? "PASS (>= 1% RBP-bound duplex hybrids)" : "LOW (< 1% — check adapter B & proximity ligation)";
  return finiteOk({ ok: true, hybridPct: pct, status, tableData: { columns: ["hiCLIP Hybrid Read QC", "Value"], rows: [["Hybrid read %", `${pct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeHicUvQc(input: { uvEnrichFold?: number }): Result<{ uvEnrichFold: number; status: string; tableData: TableData }> {
  const fold = input?.uvEnrichFold ?? 12;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "UV enrichment fold must be finite in [0, 1000]." };
  const status = fold >= 5 ? "PASS (>= 5x UV+ / UV- RBP crosslink enrichment)" : "LOW (< 5x — check UV 254 nm dose / IP stringency)";
  return finiteOk({ ok: true, uvEnrichFold: fold, status, tableData: { columns: ["hiCLIP UV Crosslink QC", "Value"], rows: [["UV+/UV- fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}
