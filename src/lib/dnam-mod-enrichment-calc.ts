// DNA 6mA/4mC IP/Input enrichment mix, fold enrichment, and background QC (Roadmap D4-348).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDnamIpMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; ipBufUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const ipBufUl = f * 100;
  const totalUl = f * 500;
  return finiteOk({ ok: true, totalUl, ipBufUl, tableData: { columns: ["DNA 6mA/4mC IP Mix", "Volume (µL)"], rows: [["IP Buffer (5×)", ipBufUl.toFixed(1)], ["Anti-6mA/4mC Ab", (f * 2).toFixed(1)], ["Protein A/G Beads", (f * 20).toFixed(1)], ["Sheared DNA + Water", (f * 378).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeDnamFoldEnrich(input: { ipPct?: number; inputPct?: number }): Result<{ foldEnrich: number; tableData: TableData }> {
  const ip = input?.ipPct ?? 12;
  const inp = input?.inputPct ?? 1.5;
  if (![ip, inp].every(Number.isFinite) || ip < 0 || ip > 100 || inp <= 0 || inp > 100) {
    return { ok: false, error: "Require ipPct in [0, 100] and inputPct in (0, 100]." };
  }
  const foldEnrich = ip / inp;
  return finiteOk({ ok: true, foldEnrich, tableData: { columns: ["DNA Enrichment", "Value"], rows: [["Fold Enrichment", `${foldEnrich.toFixed(2)}×`]] } });
}

export function computeDnamBgQc(input: { bgPct?: number }): Result<{ bgPct: number; status: string; tableData: TableData }> {
  const b = input?.bgPct ?? 0.4;
  if (!Number.isFinite(b) || b < 0 || b > 100) return { ok: false, error: "Background % must be finite in [0, 100]." };
  const status = b < 1 ? "PASS (<1% IgG/unmodified bg)" : "CHECK (>=1% background)";
  return finiteOk({ ok: true, bgPct: b, status, tableData: { columns: ["DNA IP Bg QC", "Value"], rows: [["Background %", `${b.toFixed(2)}%`], ["Status", status]] } });
}
