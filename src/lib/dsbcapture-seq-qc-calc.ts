// DSBCapture in situ DSB end-repair/A-tailing mix, P5-adapter capture fold QC, and break precision % QC (Roadmap D4-410).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDscTailMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; klenowUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const klenowUl = f * 3;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, klenowUl, tableData: { columns: ["DSBCapture A-Tailing Mix", "Volume (µL)"], rows: [["Klenow Fragment (3'->5' exo-)", klenowUl.toFixed(1)], ["10× NEBuffer 2 + 1 mM dATP", (f * 10).toFixed(1)], ["Blunted Fixed Nuclei + Water", (f * 37).toFixed(1)], ["Total A-Tailing Mix", totalUl.toFixed(1)]] } });
}

export function computeDscCapQc(input: { captureFold?: number }): Result<{ captureFold: number; status: string; tableData: TableData }> {
  const fold = input?.captureFold ?? 22;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "Capture fold must be finite in [0, 1000]." };
  const status = fold >= 10 ? "PASS (>= 10x biotinylated P5-adapter DSB capture)" : "LOW (< 10x — verify in situ A-tailing & P5 ligation)";
  return finiteOk({ ok: true, captureFold: fold, status, tableData: { columns: ["DSBCapture Enrichment QC", "Value"], rows: [["P5 capture fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}

export function computeDscPrecQc(input: { singleNtPct?: number }): Result<{ singleNtPct: number; status: string; tableData: TableData }> {
  const pct = input?.singleNtPct ?? 82;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Single-nt precision % must be finite in [0, 100]." };
  const status = pct >= 70 ? "PASS (>= 70% reads within +/- 1 bp of EcoRV control break)" : "LOW (< 70% — check exonuclease over-resection during blunting)";
  return finiteOk({ ok: true, singleNtPct: pct, status, tableData: { columns: ["DSBCapture Precision QC", "Value"], rows: [["Single-nt precision (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
