// 5fU chemical labeling mix, IP/Input enrichment & background QC (Roadmap D4-342).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeF5uLabelMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; biotinUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const biotinUl = f * 5;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, biotinUl, tableData: { columns: ["5fU Labeling Mix", "Volume (µL)"], rows: [["Biotin-Hydrazide", biotinUl.toFixed(1)], ["Buffer + RNA", (f * 45).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeF5uEnrichRatio(input: { ipSignal?: number; inputSignal?: number }): Result<{ foldEnrich: number; log2Fc: number; tableData: TableData }> {
  const ip = input?.ipSignal ?? 64;
  const inp = input?.inputSignal ?? 8;
  if (![ip, inp].every(Number.isFinite) || ip <= 0 || inp <= 0) {
    return { ok: false, error: "Require ipSignal > 0 and inputSignal > 0." };
  }
  const log2Fc = Math.log2(ip) - Math.log2(inp);
  const foldEnrich = Math.pow(2, log2Fc);
  if (!Number.isFinite(foldEnrich) || foldEnrich === 0) return { ok: false, error: `Fold enrichment is outside the representable range (log2FC=${log2Fc.toFixed(2)}); check signal magnitudes.` };
  return finiteOk({ ok: true, foldEnrich, log2Fc, tableData: { columns: ["5fU Enrichment", "Value"], rows: [["Fold Enrichment", `${foldEnrich.toFixed(2)}×`], ["log2FC", log2Fc.toFixed(2)]] } });
}

export function computeF5uBgQc(input: { signalPct?: number; bgPct?: number }): Result<{ netPct: number; status: string; tableData: TableData }> {
  const sig = input?.signalPct ?? 14;
  const bg = input?.bgPct ?? 3;
  if (![sig, bg].every(Number.isFinite) || sig < 0 || sig > 100 || bg < 0 || bg > 100) {
    return { ok: false, error: "Percentages must be finite in [0, 100]." };
  }
  const netPct = sig - bg;
  const status = netPct >= 5 ? "PASS (>=5% net signal)" : "LOW (<5% net signal)";
  return finiteOk({ ok: true, netPct, status, tableData: { columns: ["5fU Background QC", "Value"], rows: [["Signal - Background", `${netPct.toFixed(2)}%`], ["Status", status]] } });
}
