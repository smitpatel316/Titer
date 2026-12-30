// eCLIP-seq UV crosslink, SMInput split & enrichment calculator (Roadmap D4-318).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeEclipUv254(input: { targetMjCm2?: number; intensityMwCm2?: number }): Result<{ seconds: number; tableData: TableData }> {
  const dose = input?.targetMjCm2 ?? 400; const inten = input?.intensityMwCm2 ?? 4;
  if (![dose, inten].every(Number.isFinite) || dose <= 0 || inten <= 0) return { ok: false, error: "Dose and intensity must be > 0." };
  const seconds = dose / inten;
  return finiteOk({ ok: true, seconds, tableData: { columns: ["eCLIP UV 254 nm", "Value"], rows: [["Exposure Time", `${seconds.toFixed(1)} s`]] } });
}

export function computeEclipInputSplit(input: { lysateUl?: number; smInputPct?: number }): Result<{ smInputUl: number; ipUl: number; tableData: TableData }> {
  const tot = input?.lysateUl ?? 1000; const pct = input?.smInputPct ?? 2;
  if (![tot, pct].every(Number.isFinite) || tot <= 0 || pct <= 0 || pct >= 100) return { ok: false, error: "Require lysateUl > 0 and 0 < smInputPct < 100." };
  const smInputUl = tot * (pct / 100);
  const ipUl = tot - smInputUl;
  return finiteOk({ ok: true, smInputUl, ipUl, tableData: { columns: ["eCLIP Lysate Split", "Volume"], rows: [["SMInput", `${smInputUl.toFixed(1)} µL (${pct}%)`], ["IP Fraction", `${ipUl.toFixed(1)} µL`]] } });
}

export function computeEclipEnrichFc(input: { ipRpm: number; smInputRpm: number }): Result<{ foldChange: number; log2Fc: number; tableData: TableData }> {
  const ip = input?.ipRpm; const sm = input?.smInputRpm;
  if (![ip, sm].every(Number.isFinite) || ip <= 0 || sm <= 0) return { ok: false, error: "Both ipRpm and smInputRpm must be finite and > 0." };
  const foldChange = ip / sm;
  const log2Fc = Math.log2(foldChange);
  return finiteOk({ ok: true, foldChange, log2Fc, tableData: { columns: ["eCLIP Enrichment", "Value"], rows: [["IP / SMInput FC", `${foldChange.toFixed(2)}×`], ["log2 Enrichment", log2Fc.toFixed(3)]] } });
}
