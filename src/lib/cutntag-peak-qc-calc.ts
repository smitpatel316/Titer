// CUT&Tag pA-Tn5 tagmentation mix, FRiP %, and spike-in scale factor (Roadmap D4-364).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCntTagMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; tn5Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const tn5Ul = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, tn5Ul, tableData: { columns: ["CUT&Tag pA-Tn5 Mix", "Volume (µL)"], rows: [["Tagmentation Buffer", (f * 45).toFixed(1)], ["pA-Tn5 Adapter Complex", tn5Ul.toFixed(1)], ["Nuclei + ConA Beads", (f * 3).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeCntFripPct(input: { peakReads?: number; totalReads?: number }): Result<{ fripPct: number; tableData: TableData }> {
  const pk = input?.peakReads ?? 32;
  const tot = input?.totalReads ?? 100;
  if (![pk, tot].every(Number.isFinite) || pk < 0 || tot <= 0 || pk > tot) {
    return { ok: false, error: "Require 0 <= peakReads <= totalReads and totalReads > 0." };
  }
  const fripPct = (pk / tot) * 100;
  return finiteOk({ ok: true, fripPct, tableData: { columns: ["CUT&Tag FRiP", "Value"], rows: [["FRiP %", `${fripPct.toFixed(2)}%`]] } });
}

export function computeCntSpikeScale(input: { spikeReads?: number; targetConst?: number }): Result<{ scaleFactor: number; tableData: TableData }> {
  const sp = input?.spikeReads ?? 5000;
  const c = input?.targetConst ?? 10000;
  if (![sp, c].every(Number.isFinite) || sp <= 0 || c <= 0) {
    return { ok: false, error: "Require spikeReads > 0 and targetConst > 0." };
  }
  const scaleFactor = c / sp;
  return finiteOk({ ok: true, scaleFactor, tableData: { columns: ["CUT&Tag Spike-In Scale", "Value"], rows: [["E. coli Spike Reads", String(sp)], ["Scale Factor", scaleFactor.toFixed(4)]] } });
}
