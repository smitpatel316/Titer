// GOTI two-cell embryo Cre/editor microinjection mix, FACS tdTomato+ purity % QC, and SNV fold QC (Roadmap D4-414).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGotInjMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; creUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? NaN;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const creUl = f * 1;
  const totalUl = f * 10;
  return finiteOk({ ok: true, totalUl, creUl, tableData: { columns: ["GOTI Two-Cell Injection Mix", "Volume (µL)"], rows: [["Cre mRNA (2 ng/µL final)", creUl.toFixed(1)], ["Editor mRNA + sgRNA (50 ng/µL)", (f * 3).toFixed(1)], ["RNase-Free Injection Buffer", (f * 6).toFixed(1)], ["Total Injection Mix", totalUl.toFixed(1)]] } });
}

export function computeGotFacsQc(input: { purityPct?: number }): Result<{ purityPct: number; status: string; tableData: TableData }> {
  const pct = input?.purityPct ?? NaN;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "FACS purity % must be finite in [0, 100]." };
  const status = pct >= 95 ? "PASS (>= 95% tdTomato+ vs tdTomato- FACS sort purity)" : "LOW (< 95% — cross-contamination masks de novo SNV calls)";
  return finiteOk({ ok: true, purityPct: pct, status, tableData: { columns: ["GOTI FACS Purity QC", "Value"], rows: [["tdTomato+ sort purity (%)", `${String(pct)}%`], ["Status", status]] } });
}

export function computeGotSnvQc(input: { snvFold?: number }): Result<{ snvFold: number; status: string; tableData: TableData }> {
  const fold = input?.snvFold ?? NaN;
  if (!Number.isFinite(fold) || fold < 0 || fold > 100) return { ok: false, error: "SNV fold-enrichment must be finite in [0, 100]." };
  const status = fold <= 1.5 ? "BASELINE (<= 1.5x Cre-only control — no excess off-target SNVs)" : "ELEVATED (> 1.5x — inspect C->T / A->G base-editor off-target mutational signature)";
  return finiteOk({ ok: true, snvFold: fold, status, tableData: { columns: ["GOTI De Novo SNV QC", "Value"], rows: [["SNV fold vs Cre-only", `${fold.toFixed(2)}x`], ["Status", status]] } });
}
