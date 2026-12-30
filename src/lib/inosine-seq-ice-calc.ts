// ICE-seq acrylonitrile cyanoethylation, A>G conversion & editing QC (Roadmap D4-334).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIceCyanoMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; acrylUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const acrylUl = f * 1.6;
  const totalUl = f * 30;
  return finiteOk({ ok: true, totalUl, acrylUl, tableData: { columns: ["ICE-seq Cyano Mix", "Volume (µL)"], rows: [["Acrylonitrile", acrylUl.toFixed(2)], ["50% EtOH / TEAA Buffer", (f * 28.4).toFixed(2)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeIceAgRate(input: { gReads?: number; totalReads?: number }): Result<{ agPct: number; tableData: TableData }> {
  const g = input?.gReads ?? 72;
  const tot = input?.totalReads ?? 200;
  if (![g, tot].every(Number.isFinite) || g < 0 || tot <= 0 || g > tot) {
    return { ok: false, error: "Require 0 <= gReads <= totalReads and totalReads > 0." };
  }
  const agPct = (g / tot) * 100;
  return finiteOk({ ok: true, agPct, tableData: { columns: ["ICE-seq A>G Rate", "Value"], rows: [["A>G Conversion %", `${agPct.toFixed(2)}%`]] } });
}

export function computeIceEditQc(input: { mockAgPct?: number; cePlusAgPct?: number }): Result<{ deltaPct: number; status: string; tableData: TableData }> {
  const mk = input?.mockAgPct ?? 36;
  const ce = input?.cePlusAgPct ?? 8;
  if (![mk, ce].every(Number.isFinite) || mk < 0 || mk > 100 || ce < 0 || ce > 100) {
    return { ok: false, error: "Percentages must be finite in [0, 100]." };
  }
  const deltaPct = mk - ce;
  const status = deltaPct >= 15 ? "CALL (>=15% CE erase)" : "NO CALL (<15% erase)";
  return finiteOk({ ok: true, deltaPct, status, tableData: { columns: ["ICE-seq Edit QC", "Value"], rows: [["Mock - CE+", `${deltaPct.toFixed(2)}%`], ["Status", status]] } });
}
