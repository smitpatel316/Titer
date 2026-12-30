// oxBS-seq 5mC/5hmC oxidation & subtraction calculator (Roadmap D4-308).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeOxbsOxidationMix(input: { nSamples: number; overagePct?: number }): Result<{ oxidantUl: number; naohUl: number; tableData: TableData }> {
  const n = input?.nSamples; const ov = input?.overagePct ?? 10;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 0) return { ok: false, error: "Require integer nSamples >= 1 and overagePct >= 0." };
  const eff = n * (1 + ov / 100);
  const oxidantUl = eff * 1;
  const naohUl = eff * 1;
  return finiteOk({ ok: true, oxidantUl, naohUl, tableData: { columns: ["oxBS-seq Oxidation Mix", "Volume"], rows: [["KRuO4 Oxidant", `${oxidantUl.toFixed(1)} µL`], ["NaOH Denat", `${naohUl.toFixed(1)} µL`]] } });
}

export function computeOxbs5hmcSubtract(input: { bsBeta: number; oxbsBeta: number }): Result<{ delta5hmc: number; clipped: boolean; tableData: TableData }> {
  const bs = input?.bsBeta; const ox = input?.oxbsBeta;
  if (![bs, ox].every(Number.isFinite) || bs < 0 || bs > 1 || ox < 0 || ox > 1) return { ok: false, error: "Beta values must be within [0, 1]." };
  const raw = bs - ox;
  const delta5hmc = Math.max(0, raw);
  return finiteOk({ ok: true, delta5hmc, clipped: raw < 0, tableData: { columns: ["oxBS-seq 5hmC", "Value"], rows: [["Estimated 5hmC", `${(delta5hmc * 100).toFixed(1)}%`], ["True 5mC (oxBS)", `${(ox * 100).toFixed(1)}%`]] } });
}

export function computeOxbsEfficiencyQc(input: { spike5hmcConvertedPct: number }): Result<{ pass: boolean; tableData: TableData }> {
  const p = input?.spike5hmcConvertedPct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Conversion % must be within [0, 100]." };
  const pass = p >= 90;
  return finiteOk({ ok: true, pass, tableData: { columns: ["oxBS-seq Oxidation QC", "Value"], rows: [["5hmC Spike Converted", `${p.toFixed(1)}% (${pass ? "PASS >=90%" : "FAIL <90%"})`]] } });
}
