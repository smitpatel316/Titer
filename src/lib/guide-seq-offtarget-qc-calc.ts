// GUIDE-seq dsODN nucleofection mix, on-target tag integration % QC, and off-target specificity QC (Roadmap D4-396).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGdsOdnMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; dsOdnUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const dsOdnUl = f * 1.5;
  const totalUl = f * 20;
  // Sweep210: displayed components must sum to the displayed total
  // (largest-remainder rounding in tenths of a uL).
  const parts = [dsOdnUl, f * 3.5, f * 15];
  const tenths = parts.map((v) => Math.floor(v * 10));
  let remainder = Math.round(totalUl * 10) - tenths.reduce((a, b) => a + b, 0);
  const byFrac = parts.map((v, i) => [v * 10 - tenths[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; remainder > 0 && k < byFrac.length; k++, remainder--) tenths[byFrac[k][1]] += 1;
  const shown = tenths.map((t) => (t / 10).toFixed(1));
  return finiteOk({ ok: true, totalUl, dsOdnUl, tableData: { columns: ["GUIDE-seq dsODN Mix", "Volume (µL)"], rows: [["100 µM dsODN Tag (5 pmol/rxn)", shown[0]], ["Cas9 RNP Complex", shown[1]], ["Nucleofection Solution + Cells", shown[2]], ["Total Mix", totalUl.toFixed(1)]] } });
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
