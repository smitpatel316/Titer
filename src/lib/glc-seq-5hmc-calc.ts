// 5hmC beta-GT glucosylation mix, protection %, and spike-in QC (Roadmap D4-346).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGlcBgtMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; bgtUl: number; udpGlcUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const bgtUl = f * 1;
  const udpGlcUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, bgtUl, udpGlcUl, tableData: { columns: ["5hmC beta-GT Mix", "Volume (µL)"], rows: [["T4 beta-GT (10 U/µL)", bgtUl.toFixed(1)], ["NEBuffer 4 (10×)", (f * 5).toFixed(1)], ["UDP-Glucose (10 mM)", udpGlcUl.toFixed(1)], ["DNA + Water", (f * 42).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeGlcProtPct(input: { protReads?: number; totalReads?: number }): Result<{ protPct: number; tableData: TableData }> {
  const pr = input?.protReads ?? 88;
  const tot = input?.totalReads ?? 100;
  if (![pr, tot].every(Number.isFinite) || pr < 0 || tot <= 0 || pr > tot) {
    return { ok: false, error: "Require 0 <= protReads <= totalReads and totalReads > 0." };
  }
  const protPct = (pr / tot) * 100;
  return finiteOk({ ok: true, protPct, tableData: { columns: ["5hmC Protection", "Value"], rows: [["Protected %", `${protPct.toFixed(2)}%`]] } });
}

export function computeGlcSpikeQc(input: { protPct?: number }): Result<{ protPct: number; status: string; tableData: TableData }> {
  const p = input?.protPct ?? 88;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Protection % must be finite in [0, 100]." };
  const status = p >= 80 ? "PASS (>=80% 5hmC spike-in)" : "CHECK (<80% glucosylation)";
  return finiteOk({ ok: true, protPct: p, status, tableData: { columns: ["5hmC Spike-In QC", "Value"], rows: [["5hmC Prot %", `${p.toFixed(1)}%`], ["Status", status]] } });
}
