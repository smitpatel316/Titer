// UDiTaS Tn5 tagmentation mix, structural-variant junction capture % QC, and UMI deduplication QC (Roadmap D4-416).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeUdiTn5Mix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; tn5Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? NaN;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const tn5Ul = f * 2;
  const totalUl = f * 20;
  return finiteOk({ ok: true, totalUl, tn5Ul, tableData: { columns: ["UDiTaS Tn5 Tagmentation Mix", "Volume (µL)"], rows: [["Loaded Tn5 Transposome (UMI-i5)", tn5Ul.toFixed(1)], ["5× TAPS-DMF Buffer", (f * 4).toFixed(1)], ["Edited gDNA (50 ng) + Water", (f * 14).toFixed(1)], ["Total Tagmentation Mix", totalUl.toFixed(1)]] } });
}

export function computeUdiSvQc(input: { svJunctionPct?: number }): Result<{ svJunctionPct: number; status: string; tableData: TableData }> {
  const pct = input?.svJunctionPct ?? NaN;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "SV junction % must be finite in [0, 100]." };
  const status = pct >= 1.0 ? "DETECTED (>= 1.0% large deletion/inversion/translocation junctions)" : "LOW (< 1.0% — near UDiTaS detection floor; confirm depth)";
  return finiteOk({ ok: true, svJunctionPct: pct, status, tableData: { columns: ["UDiTaS SV Junction QC", "Value"], rows: [["SV junction share (%)", `${pct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeUdiUmiQc(input: { umiUniquePct?: number }): Result<{ umiUniquePct: number; status: string; tableData: TableData }> {
  const pct = input?.umiUniquePct ?? NaN;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Unique UMI % must be finite in [0, 100]." };
  const status = pct >= 25 ? "PASS (>= 25% unique collapsed UMI molecules)" : "LOW (< 25% — PCR over-amplification or low input DNA)";
  return finiteOk({ ok: true, umiUniquePct: pct, status, tableData: { columns: ["UDiTaS UMI Collapse QC", "Value"], rows: [["Unique collapsed UMIs (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
