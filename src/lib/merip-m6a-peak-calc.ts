// MeRIP-seq m6A RNA fragmentation, IP/Input split & enrichment QC (Roadmap D4-324).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMeripFragMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; zncl2Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const zncl2Ul = f * 2;
  const totalUl = f * 20;
  return finiteOk({ ok: true, totalUl, zncl2Ul, tableData: { columns: ["MeRIP Fragmentation Mix", "Volume (µL)"], rows: [["10× ZnCl2 Buffer", zncl2Ul.toFixed(1)], ["RNA + Nuclease-free Water", (f * 18).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeMeripIpSplit(input: { totalRnaUg?: number; inputFracPct?: number }): Result<{ inputUg: number; ipUg: number; tableData: TableData }> {
  const tot = input?.totalRnaUg ?? 10;
  const pct = input?.inputFracPct ?? 10;
  if (![tot, pct].every(Number.isFinite) || tot <= 0 || pct <= 0 || pct >= 50) {
    return { ok: false, error: "Require totalRnaUg > 0 and 0 < inputFracPct < 50." };
  }
  const inputUg = tot * (pct / 100);
  const ipUg = tot - inputUg;
  return finiteOk({ ok: true, inputUg, ipUg, tableData: { columns: ["MeRIP Split", "RNA (µg)"], rows: [[`Input (${pct}%)`, inputUg.toFixed(2)], [`m6A IP (${(100 - pct).toFixed(0)}%)`, ipUg.toFixed(2)]] } });
}

export function computeMeripEnrichQc(input: { ipSignal?: number; inputSignal?: number }): Result<{ foldEnrich: number; log2Fc: number; status: string; tableData: TableData }> {
  const ip = input?.ipSignal ?? 80;
  const inp = input?.inputSignal ?? 10;
  if (![ip, inp].every(Number.isFinite) || ip <= 0 || inp <= 0) {
    return { ok: false, error: "Require ipSignal > 0 and inputSignal > 0." };
  }
  const foldEnrich = ip / inp;
  const log2Fc = Math.log2(foldEnrich);
  const status = foldEnrich >= 4 ? "PASS (>=4x)" : "LOW (<4x)";
  return finiteOk({ ok: true, foldEnrich, log2Fc, status, tableData: { columns: ["MeRIP Enrichment QC", "Value"], rows: [["Fold Enrichment", `${foldEnrich.toFixed(2)}×`], ["log2FC", log2Fc.toFixed(2)], ["Status", status]] } });
}
