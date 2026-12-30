// TAB-seq Tet-assisted bisulfite 5hmC calculator (Roadmap D4-314).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTabseqBetaGtMix(input: { nSamples: number; overagePct?: number }): Result<{ bgtUl: number; udpGluUl: number; tableData: TableData }> {
  const n = input?.nSamples; const ov = input?.overagePct ?? 10;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 0) return { ok: false, error: "Require integer nSamples >= 1 and overagePct >= 0." };
  const eff = n * (1 + ov / 100);
  const bgtUl = eff * 1;
  const udpGluUl = eff * 2;
  return finiteOk({ ok: true, bgtUl, udpGluUl, tableData: { columns: ["TAB-seq β-GT Mix", "Volume"], rows: [["β-GT Enzyme", `${bgtUl.toFixed(1)} µL`], ["UDP-Glucose", `${udpGluUl.toFixed(1)} µL`]] } });
}

export function computeTabseqTetOxMix(input: { nSamples: number; overagePct?: number }): Result<{ tet1Ul: number; bufferUl: number; tableData: TableData }> {
  const n = input?.nSamples; const ov = input?.overagePct ?? 10;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 0) return { ok: false, error: "Require integer nSamples >= 1 and overagePct >= 0." };
  const eff = n * (1 + ov / 100);
  const tet1Ul = eff * 5;
  const bufferUl = eff * 10;
  return finiteOk({ ok: true, tet1Ul, bufferUl, tableData: { columns: ["TAB-seq TET1 Mix", "Volume"], rows: [["mTet1 Enzyme", `${tet1Ul.toFixed(1)} µL`], ["Oxidation Buffer", `${bufferUl.toFixed(1)} µL`]] } });
}

export function computeTabseqProtectionQc(input: { spike5hmcProtectedPct: number }): Result<{ pass: boolean; tableData: TableData }> {
  const p = input?.spike5hmcProtectedPct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Protection % must be within [0, 100]." };
  const pass = p >= 85;
  return finiteOk({ ok: true, pass, tableData: { columns: ["TAB-seq 5hmC QC", "Value"], rows: [["5hmC Protected", `${p.toFixed(1)}% (${pass ? "PASS >=85%" : "FAIL <85%"})`]] } });
}
