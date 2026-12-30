// Pseudo-seq CMC modification, alkaline reversal & RT-stop QC (Roadmap D4-328).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePsiCmcMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; cmcUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const cmcUl = f * 20;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, cmcUl, tableData: { columns: ["Pseudo-seq CMC Mix", "Volume (µL)"], rows: [["CMC (0.4 M in BEU)", cmcUl.toFixed(1)], ["BEU Buffer + RNA", (f * 30).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computePsiAlkRev(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const totalUl = n * ov * 40;
  return finiteOk({ ok: true, totalUl, tableData: { columns: ["Alkaline Reversal Buffer", "Volume (µL)"], rows: [["50 mM Na2CO3 (pH 10.4)", totalUl.toFixed(1)]] } });
}

export function computePsiRtStop(input: { cmcStopRate?: number; mockStopRate?: number }): Result<{ ratio: number; status: string; tableData: TableData }> {
  const cmc = input?.cmcStopRate ?? 0.24;
  const mock = input?.mockStopRate ?? 0.04;
  if (![cmc, mock].every(Number.isFinite) || cmc < 0 || mock <= 0 || cmc > 1 || mock > 1) {
    return { ok: false, error: "Require 0 <= cmcStopRate <= 1 and 0 < mockStopRate <= 1." };
  }
  const ratio = cmc / mock;
  const status = ratio >= 3 ? "PASS (>=3x)" : "LOW (<3x)";
  return finiteOk({ ok: true, ratio, status, tableData: { columns: ["Pseudo-seq RT-Stop QC", "Value"], rows: [["CMC / Mock Ratio", `${ratio.toFixed(2)}×`], ["Status", status]] } });
}
