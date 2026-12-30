// f5C-seq redBS reduction mix, C>T conversion & spike-in QC (Roadmap D4-340).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeF5cRedbsMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; nabh4Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const nabh4Ul = f * 4;
  const totalUl = f * 20;
  return finiteOk({ ok: true, totalUl, nabh4Ul, tableData: { columns: ["f5C redBS Mix", "Volume (µL)"], rows: [["NaBH4 (fresh)", nabh4Ul.toFixed(1)], ["DNA + Water", (f * 16).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeF5cCtRate(input: { ctReads?: number; totalReads?: number }): Result<{ ctPct: number; tableData: TableData }> {
  const ct = input?.ctReads ?? 90;
  const tot = input?.totalReads ?? 100;
  if (![ct, tot].every(Number.isFinite) || ct < 0 || tot <= 0 || ct > tot) {
    return { ok: false, error: "Require 0 <= ctReads <= totalReads and totalReads > 0." };
  }
  const ctPct = (ct / tot) * 100;
  return finiteOk({ ok: true, ctPct, tableData: { columns: ["f5C C>T Rate", "Value"], rows: [["Conversion %", `${ctPct.toFixed(2)}%`]] } });
}

export function computeF5cSpikeQc(input: { spikeConvPct?: number }): Result<{ spikeConvPct: number; status: string; tableData: TableData }> {
  const s = input?.spikeConvPct ?? 91;
  if (!Number.isFinite(s) || s < 0 || s > 100) return { ok: false, error: "Spike-in % must be finite in [0, 100]." };
  const status = s >= 85 ? "PASS (>=85% 5fC spike-in)" : "LOW (<85% reduction)";
  return finiteOk({ ok: true, spikeConvPct: s, status, tableData: { columns: ["f5C Spike-In QC", "Value"], rows: [["5fC Conversion %", `${s.toFixed(1)}%`], ["Status", status]] } });
}
