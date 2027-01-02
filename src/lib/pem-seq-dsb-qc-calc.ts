// PEM-seq biotinylated primer-extension mix, editing/translocation ratio QC, and RMB deduplication QC (Roadmap D4-420).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePemExtMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; primerUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? NaN;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const primerUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, primerUl, tableData: { columns: ["PEM-seq Primer Extension Mix", "Volume (µL)"], rows: [["10 µM Biotinylated Bait Primer", primerUl.toFixed(1)], ["5× Bst / Taq Buffer + dNTPs + Enzyme", (f * 13).toFixed(1)], ["Sonicated gDNA (20 µg) + Water", (f * 35).toFixed(1)], ["Total Extension Mix", totalUl.toFixed(1)]] } });
}

export function computePemRatioQc(input: { editPct?: number; translocPct?: number }): Result<{ translocPer100Edits: number; status: string; tableData: TableData }> {
  const edit = input?.editPct ?? NaN;
  const tr = input?.translocPct ?? 0.5;
  if (!Number.isFinite(edit) || edit <= 0 || edit > 100) return { ok: false, error: "Editing efficiency % must be finite in (0, 100]." };
  if (!Number.isFinite(tr) || tr < 0 || tr > 100) return { ok: false, error: "Translocation % must be finite in [0, 100]." };
  const translocPer100Edits = (tr / edit) * 100;
  const status = tr > edit ? "WARN (translocation % exceeds editing % — check denominators/assay; ratio is not a per-edit probability)" : translocPer100Edits <= 2.0 ? "LOW TRANSLOCATION BURDEN (<= 2.0 per 100 edits)" : "ELEVATED TRANSLOCATION RATIO (> 2.0 per 100 edits — review sgRNA/editor)";
  return finiteOk({ ok: true, translocPer100Edits, status, tableData: { columns: ["PEM-seq Edit/Translocation QC", "Value"], rows: [["On-target editing (%)", `${edit.toFixed(2)}%`], ["Translocation rate (%)", `${tr.toFixed(3)}%`], ["Translocations / 100 edits", translocPer100Edits.toFixed(2)], ["Status", status]] } });
}

export function computePemRmbQc(input: { rmbUniquePct?: number }): Result<{ rmbUniquePct: number; status: string; tableData: TableData }> {
  const pct = input?.rmbUniquePct ?? NaN;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Unique RMB % must be finite in [0, 100]." };
  const status = pct >= 30 ? "PASS (>= 30% unique random molecular barcodes)" : "LOW (< 30% — PCR duplication excess; reduce cycles or raise input gDNA)";
  return finiteOk({ ok: true, rmbUniquePct: pct, status, tableData: { columns: ["PEM-seq RMB QC", "Value"], rows: [["Unique RMB molecules (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
