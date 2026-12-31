// Start-seq short-capped RNA prep mix, RppH decapping efficiency %, and TSS precision QC (Roadmap D4-384).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeStsPrepMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; rpphUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const rpphUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, rpphUl, tableData: { columns: ["Start-seq Decapping Mix", "Volume (µL)"], rows: [["10× ThermoPol Buffer", (f * 5).toFixed(1)], ["RppH Decapping Enzyme", rpphUl.toFixed(1)], ["Short Nuclear RNA + RNasin + Water", (f * 43).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeStsDecapQc(input: { cappedReads?: number; totalReads?: number }): Result<{ decapPct: number; status: string; tableData: TableData }> {
  const cap = input?.cappedReads ?? 86;
  const tot = input?.totalReads ?? 100;
  if (![cap, tot].every(Number.isFinite) || !Number.isInteger(cap) || !Number.isInteger(tot) || cap < 0 || tot <= 0 || cap > tot) {
    return { ok: false, error: "Require integer 0 <= cappedReads <= totalReads and totalReads > 0." };
  }
  const decapPct = (cap / tot) * 100;
  const status = decapPct >= 75 ? "PASS (>= 75% 5'-cap RppH efficiency)" : "LOW (< 75% — check CIP/RppH treatment)";
  return finiteOk({ ok: true, decapPct, status, tableData: { columns: ["Start-seq Decapping QC", "Value"], rows: [["Decapping %", `${decapPct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeStsTssQc(input: { tssWindowPct?: number }): Result<{ tssWindowPct: number; status: string; tableData: TableData }> {
  const pct = input?.tssWindowPct ?? 74;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "TSS window % must be finite in [0, 100]." };
  const status = pct >= 60 ? "PASS (>= 60% reads within +/-50 bp of TSS)" : "CHECK (< 60% TSS focusing)";
  return finiteOk({ ok: true, tssWindowPct: pct, status, tableData: { columns: ["Start-seq TSS Focusing QC", "Value"], rows: [["Within +/-50 bp TSS %", `${pct.toFixed(1)}%`], ["Status", status]] } });
}
