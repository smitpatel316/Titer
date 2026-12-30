// TAPS-seq TET oxidation + pyridine borane reduction QC (Roadmap D4-344).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTapsBoraneMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; boraneUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const boraneUl = f * 10;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, boraneUl, tableData: { columns: ["TAPS Borane Mix", "Volume (µL)"], rows: [["Pyridine Borane (10 M)", boraneUl.toFixed(1)], ["NaOAc Buffer (3 M, pH 4.3)", (f * 10).toFixed(1)], ["Oxidized DNA + Water", (f * 30).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeTapsCtRate(input: { ctReads?: number; totalReads?: number }): Result<{ ctPct: number; tableData: TableData }> {
  const ct = input?.ctReads ?? 92;
  const tot = input?.totalReads ?? 100;
  if (![ct, tot].every(Number.isFinite) || ct < 0 || tot <= 0 || ct > tot) {
    return { ok: false, error: "Require 0 <= ctReads <= totalReads and totalReads > 0." };
  }
  const ctPct = (ct / tot) * 100;
  return finiteOk({ ok: true, ctPct, tableData: { columns: ["TAPS C>T Rate", "Value"], rows: [["Conversion %", `${ctPct.toFixed(2)}%`]] } });
}

export function computeTapsSpikeQc(input: { convPct?: number }): Result<{ convPct: number; status: string; tableData: TableData }> {
  const c = input?.convPct ?? 92;
  if (!Number.isFinite(c) || c < 0 || c > 100) return { ok: false, error: "Conversion % must be finite in [0, 100]." };
  const status = c >= 85 ? "PASS (>=85% 5mC spike-in)" : "CHECK (<85% conversion)";
  return finiteOk({ ok: true, convPct: c, status, tableData: { columns: ["TAPS Spike-In QC", "Value"], rows: [["5mC Conv %", `${c.toFixed(1)}%`], ["Status", status]] } });
}
