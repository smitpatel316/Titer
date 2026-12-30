// MNase nucleosome digestion mix, mononucleosome fraction %, and 147 bp QC (Roadmap D4-360).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMnaseDigestMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; mnaseUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const mnaseUl = f * 2;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, mnaseUl, tableData: { columns: ["MNase Digest Mix", "Volume (µL)"], rows: [["MNase Buffer (10×)", (f * 10).toFixed(1)], ["BSA (100×)", (f * 1).toFixed(1)], ["MNase (1 U/µL)", mnaseUl.toFixed(1)], ["Nuclei + Water", (f * 87).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeMnaseMonoPct(input: { monoReads?: number; totalReads?: number }): Result<{ monoPct: number; tableData: TableData }> {
  const m = input?.monoReads ?? 82;
  const tot = input?.totalReads ?? 100;
  if (![m, tot].every(Number.isFinite) || m < 0 || tot <= 0 || m > tot) {
    return { ok: false, error: "Require 0 <= monoReads <= totalReads and totalReads > 0." };
  }
  const monoPct = (m / tot) * 100;
  return finiteOk({ ok: true, monoPct, tableData: { columns: ["MNase Mononucleosome", "Value"], rows: [["Mononucleosome %", `${monoPct.toFixed(2)}%`]] } });
}

export function computeMnaseFragQc(input: { peakBp?: number }): Result<{ peakBp: number; status: string; tableData: TableData }> {
  const bp = input?.peakBp ?? 147;
  if (!Number.isFinite(bp) || bp < 50 || bp > 1000) return { ok: false, error: "Peak fragment size must be finite in [50, 1000] bp." };
  const status = bp >= 135 && bp <= 160 ? "PASS (135-160 bp mononucleosome)" : "CHECK (outside 135-160 bp target)";
  return finiteOk({ ok: true, peakBp: bp, status, tableData: { columns: ["MNase Fragment QC", "Value"], rows: [["Peak size (bp)", bp.toFixed(0)], ["Status", status]] } });
}
