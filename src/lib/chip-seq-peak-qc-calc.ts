// ChIP-seq IP/Input mix, ENCODE FRiP %, and NSC/RSC cross-correlation QC (Roadmap D4-362).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeChipIpMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; beadsUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const beadsUl = f * 25;
  const totalUl = f * 500;
  return finiteOk({ ok: true, totalUl, beadsUl, tableData: { columns: ["ChIP-seq IP Mix", "Volume (µL)"], rows: [["IP Dilution Buffer", (f * 450).toFixed(1)], ["Protein A/G Beads", beadsUl.toFixed(1)], ["Antibody + Chromatin", (f * 25).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeChipFripPct(input: { peakReads?: number; totalReads?: number }): Result<{ fripPct: number; tableData: TableData }> {
  const pk = input?.peakReads ?? 15;
  const tot = input?.totalReads ?? 100;
  if (![pk, tot].every(Number.isFinite) || pk < 0 || tot <= 0 || pk > tot) {
    return { ok: false, error: "Require 0 <= peakReads <= totalReads and totalReads > 0." };
  }
  const fripPct = (pk / tot) * 100;
  return finiteOk({ ok: true, fripPct, tableData: { columns: ["ChIP-seq FRiP", "Value"], rows: [["FRiP %", `${fripPct.toFixed(2)}%`]] } });
}

export function computeChipNscRscQc(input: { nsc?: number; rsc?: number }): Result<{ nsc: number; rsc: number; status: string; tableData: TableData }> {
  const nsc = input?.nsc ?? 1.3;
  const rsc = input?.rsc ?? 1.1;
  // Negative NSC/RSC are real ENCODE fail values: report CHECK, do not
  // reject the input.
  if (!Number.isFinite(nsc) || nsc < -50 || nsc > 50) return { ok: false, error: "NSC must be finite in [-50, 50]." };
  if (!Number.isFinite(rsc) || rsc < -20 || rsc > 20) return { ok: false, error: "RSC must be finite in [-20, 20]." };
  const status = nsc >= 1.05 && rsc >= 0.8 ? "PASS (ENCODE NSC>=1.05, RSC>=0.8)" : "CHECK (below ENCODE thresholds)";
  return finiteOk({ ok: true, nsc, rsc, status, tableData: { columns: ["ChIP-seq Cross-Corr QC", "Value"], rows: [["NSC", nsc.toFixed(2)], ["RSC", rsc.toFixed(2)], ["Status", status]] } });
}
