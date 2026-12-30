// Enzymatic Methyl-seq (EM-seq) conversion & QC calculator (Roadmap D4-306).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeEmseqMasterMix(input: { nSamples: number; overagePct?: number }): Result<{ effSamples: number; tet2Ul: number; apobecUl: number; tableData: TableData }> {
  const n = input?.nSamples; const ov = input?.overagePct ?? 10;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 0) return { ok: false, error: "Require integer nSamples >= 1 and overagePct >= 0." };
  const effSamples = n * (1 + ov / 100);
  const tet2Ul = effSamples * 4;
  const apobecUl = effSamples * 1;
  return finiteOk({ ok: true, effSamples, tet2Ul, apobecUl, tableData: { columns: ["EM-seq Master Mix", "Volume"], rows: [["TET2 Enzyme", `${tet2Ul.toFixed(1)} µL`], ["APOBEC Enzyme", `${apobecUl.toFixed(1)} µL`]] } });
}

export function computeEmseqLambdaQc(input: { unmethConvertedPct: number }): Result<{ pass: boolean; unmethConvertedPct: number; tableData: TableData }> {
  const p = input?.unmethConvertedPct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Conversion % must be within [0, 100]." };
  const pass = p >= 99;
  return finiteOk({ ok: true, pass, unmethConvertedPct: p, tableData: { columns: ["EM-seq Lambda QC", "Value"], rows: [["Unmethylated Converted", `${p.toFixed(2)}% (${pass ? "PASS >=99%" : "FAIL <99%"})`]] } });
}

export function computeEmseqPuc19Qc(input: { methProtectedPct: number }): Result<{ pass: boolean; methProtectedPct: number; tableData: TableData }> {
  const p = input?.methProtectedPct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Protection % must be within [0, 100]." };
  const pass = p >= 95;
  return finiteOk({ ok: true, pass, methProtectedPct: p, tableData: { columns: ["EM-seq pUC19 QC", "Value"], rows: [["Methylated Protected", `${p.toFixed(2)}% (${pass ? "PASS >=95%" : "FAIL <95%"})`]] } });
}
