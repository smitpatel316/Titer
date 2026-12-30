// PRO-seq biotin-NTP run-on mix, promoter-proximal pausing index, and spike-in QC (Roadmap D4-372).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePrpRunonMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; biotinNtpUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const biotinNtpUl = f * 4;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, biotinNtpUl, tableData: { columns: ["PRO-seq Run-on Mix", "Volume (µL)"], rows: [["2× Run-on Buffer + Sarkosyl", (f * 50).toFixed(1)], ["Biotin-11-NTP Mix (4-biotin)", biotinNtpUl.toFixed(1)], ["RNase Inhibitor + Nuclease-free Water", (f * 46).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computePrpPauseIdx(input: { promoterDensity?: number; bodyDensity?: number }): Result<{ pausingIndex: number; status: string; tableData: TableData }> {
  const prom = input?.promoterDensity ?? 12;
  const body = input?.bodyDensity ?? 3;
  if (![prom, body].every(Number.isFinite) || prom < 0 || body <= 0) {
    return { ok: false, error: "Require promoterDensity >= 0 and bodyDensity > 0." };
  }
  const pausingIndex = prom / body;
  const status = pausingIndex >= 2 ? "PAUSED (PI >= 2 promoter-proximal)" : "ELONGATING (PI < 2)";
  return finiteOk({ ok: true, pausingIndex, status, tableData: { columns: ["PRO-seq Pausing Index", "Value"], rows: [["Pausing Index (PI)", pausingIndex.toFixed(2)], ["Status", status]] } });
}

export function computePrpSpikeQc(input: { spikeReads?: number; totalReads?: number }): Result<{ spikePct: number; status: string; tableData: TableData }> {
  const sp = input?.spikeReads ?? 4;
  const tot = input?.totalReads ?? 100;
  if (![sp, tot].every(Number.isFinite) || sp < 0 || tot <= 0 || sp > tot) {
    return { ok: false, error: "Require 0 <= spikeReads <= totalReads and totalReads > 0." };
  }
  const spikePct = (sp / tot) * 100;
  const status = spikePct >= 1 && spikePct <= 10 ? "PASS (1-10% spike-in target)" : "CHECK (outside 1-10% spike-in window)";
  return finiteOk({ ok: true, spikePct, status, tableData: { columns: ["PRO-seq Spike-in QC", "Value"], rows: [["Spike-in %", `${spikePct.toFixed(2)}%`], ["Status", status]] } });
}
