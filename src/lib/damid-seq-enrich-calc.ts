// DamID DpnI digest mix, Dam/Dam-only log2 ratio, and GATC coverage QC (Roadmap D4-358).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDamDpniMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; dpniUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const dpniUl = f * 1;
  const totalUl = f * 20;
  return finiteOk({ ok: true, totalUl, dpniUl, tableData: { columns: ["DamID DpnI Mix", "Volume (µL)"], rows: [["CutSmart Buffer (10×)", (f * 2).toFixed(1)], ["DpnI (20 U/µL)", dpniUl.toFixed(1)], ["gDNA + Water", (f * 17).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeDamLog2Ratio(input: { damSignal?: number; ctrlSignal?: number }): Result<{ log2Ratio: number; tableData: TableData }> {
  const dam = input?.damSignal ?? 8;
  const ctrl = input?.ctrlSignal ?? 2;
  if (![dam, ctrl].every(Number.isFinite) || dam <= 0 || ctrl <= 0) {
    return { ok: false, error: "Require damSignal > 0 and ctrlSignal > 0." };
  }
  const log2Ratio = Math.log2(dam) - Math.log2(ctrl);
  return finiteOk({ ok: true, log2Ratio, tableData: { columns: ["DamID Ratio", "Value"], rows: [["log2(Dam / Dam-only)", log2Ratio.toFixed(3)]] } });
}

export function computeDamGatcQc(input: { gatcCovPct?: number }): Result<{ gatcCovPct: number; status: string; tableData: TableData }> {
  const g = input?.gatcCovPct ?? 75;
  if (!Number.isFinite(g) || g < 0 || g > 100) return { ok: false, error: "GATC coverage % must be finite in [0, 100]." };
  const status = g >= 50 ? "PASS (>=50% GATC coverage)" : "CHECK (<50% sparse coverage)";
  return finiteOk({ ok: true, gatcCovPct: g, status, tableData: { columns: ["DamID GATC QC", "Value"], rows: [["GATC Cov %", `${g.toFixed(1)}%`], ["Status", status]] } });
}
