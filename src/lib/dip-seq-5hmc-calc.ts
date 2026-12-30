// 5hmC pull-down/chemical labeling mix, enrichment ratio, and background QC (Roadmap D4-352).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDipLabelMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; udpAzideUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const udpAzideUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, udpAzideUl, tableData: { columns: ["5hmC Labeling Mix", "Volume (µL)"], rows: [["Labeling Buffer (10×)", (f * 5).toFixed(1)], ["UDP-6-N3-Glc (10 mM)", udpAzideUl.toFixed(1)], ["T4 β-GT (10 U/µL)", (f * 1).toFixed(1)], ["DNA + Water", (f * 42).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeDipEnrichRatio(input: { ipPct?: number; inputPct?: number }): Result<{ ratio: number; tableData: TableData }> {
  const ip = input?.ipPct ?? 15;
  const inp = input?.inputPct ?? 1.5;
  if (![ip, inp].every(Number.isFinite) || ip < 0 || ip > 100 || inp <= 0 || inp > 100) {
    return { ok: false, error: "Require ipPct in [0, 100] and inputPct in (0, 100]." };
  }
  const ratio = ip / inp;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["5hmC Enrichment", "Value"], rows: [["IP / Input Ratio", `${ratio.toFixed(2)}×`]] } });
}

export function computeDipBgQc(input: { bgPct?: number }): Result<{ bgPct: number; status: string; tableData: TableData }> {
  const b = input?.bgPct ?? 0.3;
  if (!Number.isFinite(b) || b < 0 || b > 100) return { ok: false, error: "Background % must be finite in [0, 100]." };
  const status = b < 1 ? "PASS (<1% unmodified DNA bg)" : "CHECK (>=1% background)";
  return finiteOk({ ok: true, bgPct: b, status, tableData: { columns: ["5hmC Bg QC", "Value"], rows: [["Background %", `${b.toFixed(2)}%`], ["Status", status]] } });
}
