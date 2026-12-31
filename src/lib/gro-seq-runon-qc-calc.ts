// GRO-seq Br-UTP run-on mix, anti-BrdU enrichment QC, and strandness QC (Roadmap D4-374).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGroRunonMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; brutpUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const brutpUl = f * 5;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, brutpUl, tableData: { columns: ["GRO-seq Run-on Mix", "Volume (µL)"], rows: [["2× NRO Reaction Buffer + Sarkosyl", (f * 50).toFixed(1)], ["Br-UTP + rNTP Mix", brutpUl.toFixed(1)], ["RNase Inhibitor + Water", (f * 45).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeGroBrduQc(input: { enrichedFold?: number }): Result<{ enrichedFold: number; status: string; tableData: TableData }> {
  const fold = input?.enrichedFold ?? 24;
  if (!Number.isFinite(fold) || fold < 0 || fold > 1000) return { ok: false, error: "Fold enrichment must be finite in [0, 1000]." };
  const status = fold >= 10 ? "PASS (>= 10x Br-RNA enrichment)" : "LOW (< 10x — check anti-BrdU beads)";
  return finiteOk({ ok: true, enrichedFold: fold, status, tableData: { columns: ["GRO-seq BrdU IP QC", "Value"], rows: [["Enrichment fold", `${fold.toFixed(1)}x`], ["Status", status]] } });
}

export function computeGroStrandQc(input: { senseReads?: number; totalReads?: number }): Result<{ sensePct: number; status: string; tableData: TableData }> {
  const sense = input?.senseReads ?? 92;
  const tot = input?.totalReads ?? 100;
  if (![sense, tot].every(Number.isFinite) || !Number.isInteger(sense) || !Number.isInteger(tot) || sense < 0 || tot <= 0 || sense > tot) {
    return { ok: false, error: "Require integer 0 <= senseReads <= totalReads and totalReads > 0." };
  }
  const sensePct = (sense / tot) * 100;
  const status = sensePct >= 85 ? "PASS (>= 85% strand specificity)" : "CHECK (< 85% strand specificity)";
  return finiteOk({ ok: true, sensePct, status, tableData: { columns: ["GRO-seq Strandness QC", "Value"], rows: [["Sense %", `${sensePct.toFixed(2)}%`], ["Status", status]] } });
}
