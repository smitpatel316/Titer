// Bisulfite-seq conversion mix, unmethylated lambda C>T %, and CpG QC (Roadmap D4-350).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBisConvMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; bisUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const bisUl = f * 130;
  const totalUl = f * 150;
  return finiteOk({ ok: true, totalUl, bisUl, tableData: { columns: ["Bisulfite Conversion Mix", "Volume (µL)"], rows: [["CT Conversion Reagent", bisUl.toFixed(1)], ["DNA + Water", (f * 20).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeBisLambdaConv(input: { ctReads?: number; totalReads?: number }): Result<{ convPct: number; tableData: TableData }> {
  const ct = input?.ctReads ?? 992;
  const tot = input?.totalReads ?? 1000;
  if (![ct, tot].every(Number.isFinite) || ct < 0 || tot <= 0 || ct > tot) {
    return { ok: false, error: "Require 0 <= ctReads <= totalReads and totalReads > 0." };
  }
  const convPct = (ct / tot) * 100;
  return finiteOk({ ok: true, convPct, tableData: { columns: ["Lambda Conversion", "Value"], rows: [["C>T Conversion %", `${convPct.toFixed(2)}%`]] } });
}

export function computeBisCpgQc(input: { convPct?: number }): Result<{ convPct: number; status: string; tableData: TableData }> {
  const c = input?.convPct ?? 99.2;
  if (!Number.isFinite(c) || c < 0 || c > 100) return { ok: false, error: "Conversion % must be finite in [0, 100]." };
  const status = c >= 99 ? "PASS (>=99% unmethylated lambda)" : "CHECK (<99% bisulfite conversion)";
  return finiteOk({ ok: true, convPct: c, status, tableData: { columns: ["Bisulfite CpG QC", "Value"], rows: [["Conversion %", `${c.toFixed(2)}%`], ["Status", status]] } });
}
