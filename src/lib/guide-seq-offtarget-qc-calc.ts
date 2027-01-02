// GUIDE-seq dsODN nucleofection mix, on-target tag integration % QC, and off-target specificity QC (Roadmap D4-396).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGdsOdnMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; dsOdnUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const dsOdnUl = f * 1.5;
  const totalUl = f * 20;
  return finiteOk({ ok: true, totalUl, dsOdnUl, tableData: { columns: ["GUIDE-seq dsODN Mix", "Volume (µL)"], rows: [["100 µM dsODN Tag (5 pmol/rxn)", dsOdnUl.toFixed(1)], ["Cas9 RNP Complex", (f * 3.5).toFixed(1)], ["Nucleofection Solution + Cells", (f * 15).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeGdsOntargetQc(input: { integrationPct?: number }): Result<{ integrationPct: number; status: string; tableData: TableData }> {
  const pct = input?.integrationPct ?? 32;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "On-target integration % must be finite in [0, 100]." };
  const status = pct >= 20 ? "PASS (>= 20% on-target dsODN integration)" : "LOW (< 20% — verify dsODN phosphorothioate ends & RNP delivery)";
  return finiteOk({ ok: true, integrationPct: pct, status, tableData: { columns: ["GUIDE-seq Integration QC", "Value"], rows: [["On-target integration (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}

export function computeGdsSpecQc(input: { onTargetReadPct?: number }): Result<{ onTargetReadPct: number; status: string; tableData: TableData }> {
  const pct = input?.onTargetReadPct ?? 88;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "On-target read share % must be finite in [0, 100]." };
  const status = pct >= 80 ? "PASS (>= 80% on-target specificity)" : "REVIEW (< 80% — inspect off-target cleavage loci)";
  return finiteOk({ ok: true, onTargetReadPct: pct, status, tableData: { columns: ["GUIDE-seq Specificity QC", "Value"], rows: [["On-target read share (%)", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
