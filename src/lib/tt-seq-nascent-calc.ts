// TT-seq transient transcriptome calculator (Roadmap D4-294).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTtseq4suPulse(input: { cultureMl: number; targetUm?: number; stockMm?: number }): Result<{ volumeUl: number; tableData: TableData }> {
  const ml = input?.cultureMl; const tgt = input?.targetUm ?? 1000; const stk = input?.stockMm ?? 500;
  if (![ml, tgt, stk].every(Number.isFinite) || ml <= 0 || tgt <= 0 || stk <= 0 || tgt >= stk * 1000) return { ok: false, error: "Volume and concentrations must be > 0 and target (uM) below stock (mM x 1000)." };
  const volumeUl = (ml * tgt) / stk;
  return finiteOk({ ok: true, volumeUl, tableData: { columns: ["TT-seq 4sU Pulse", "Volume"], rows: [[`4sU Stock (${stk} mM)`, `${volumeUl.toFixed(1)} µL`]] } });
}
export function computeTtseqSynthesisRate(input: { nascentReads: number; pulseMin: number; geneKb: number }): Result<{ readsPerMinKb: number; tableData: TableData }> {
  const { nascentReads, pulseMin, geneKb } = input ?? {};
  if (![nascentReads, pulseMin, geneKb].every(Number.isFinite) || !Number.isInteger(nascentReads) || nascentReads < 0 || pulseMin <= 0 || geneKb <= 0) return { ok: false, error: "Require integer nascentReads >= 0, pulseMin > 0, geneKb > 0." };
  const readsPerMinKb = nascentReads / (pulseMin * geneKb);
  return finiteOk({ ok: true, readsPerMinKb, tableData: { columns: ["TT-seq Synthesis Rate", "Value"], rows: [["Rate", `${readsPerMinKb.toFixed(2)} reads/min/kb`]] } });
}
export function computeTtseqHalflifeRatio(input: { totalRpkm: number; nascentRpkm: number; pulseMin: number }): Result<{ halfLifeMin: number; tableData: TableData }> {
  const { totalRpkm, nascentRpkm, pulseMin } = input ?? {};
  if (![totalRpkm, nascentRpkm, pulseMin].every(Number.isFinite) || totalRpkm <= 0 || nascentRpkm <= 0 || pulseMin <= 0) return { ok: false, error: "RPKM and pulse time must be > 0." };
  const halfLifeMin = Math.LN2 * (totalRpkm / nascentRpkm) * pulseMin;
  return finiteOk({ ok: true, halfLifeMin, tableData: { columns: ["TT-seq RNA Half-Life", "Value"], rows: [["Estimated t½", `${halfLifeMin.toFixed(1)} min`]] } });
}
