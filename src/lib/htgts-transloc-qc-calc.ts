// LAM-HTGTS bait-primer linear amplification mix, junction capture % QC, and translocation complexity QC (Roadmap D4-408).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeHtgLamMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; primerUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const primerUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, primerUl, tableData: { columns: ["LAM-HTGTS Linear Amp Mix", "Volume (µL)"], rows: [["10 µM 5'-Biotin Bait Primer", primerUl.toFixed(1)], ["10× Taq Buffer + dNTPs + Taq Pol", (f * 8).toFixed(1)], ["Sonicated gDNA (10 µg) + Water", (f * 40).toFixed(1)], ["Total LAM-PCR Mix", totalUl.toFixed(1)]] } });
}

export function computeHtgJuncQc(input: { junctionPct?: number }): Result<{ junctionPct: number; status: string; tableData: TableData }> {
  const pct = input?.junctionPct ?? 18;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Junction capture % must be finite in [0, 100]." };
  const status = pct >= 10 ? "PASS (>= 10% bait-prey junction capture)" : "LOW (< 10% — check streptavidin enrichment & bridge-adapter ligation)";
  return finiteOk({ ok: true, junctionPct: pct, status, tableData: { columns: ["LAM-HTGTS Junction QC", "Value"], rows: [["Bait-prey junction rate (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}

export function computeHtgCompQc(input: { uniqueJunctions?: number }): Result<{ uniqueJunctions: number; status: string; tableData: TableData }> {
  const cnt = input?.uniqueJunctions ?? 12500;
  if (!Number.isFinite(cnt) || !Number.isInteger(cnt) || cnt < 0 || cnt > 10000000) {
    return { ok: false, error: "Unique junctions must be an integer in [0, 10000000]." };
  }
  const status = cnt >= 5000 ? "PASS (>= 5000 unique translocation junctions)" : "LOW (< 5000 — increase input gDNA or pooled LAM-PCR libraries)";
  return finiteOk({ ok: true, uniqueJunctions: cnt, status, tableData: { columns: ["LAM-HTGTS Complexity QC", "Value"], rows: [["Unique junctions", String(cnt)], ["Status", status]] } });
}
