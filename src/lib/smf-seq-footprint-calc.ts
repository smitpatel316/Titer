// Single-molecule footprinting (SMF) methyltransferase mix, methylation %, and co-occupancy QC (Roadmap D4-354).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSmfMtaseMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; cviPiUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const cviPiUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, cviPiUl, tableData: { columns: ["SMF M.CviPI Mix", "Volume (µL)"], rows: [["GpC Buffer (10×)", (f * 5).toFixed(1)], ["M.CviPI (4 U/µL)", cviPiUl.toFixed(1)], ["SAM (32 mM)", (f * 1).toFixed(1)], ["Nuclei + Water", (f * 42).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeSmfMethPct(input: { methReads?: number; totalReads?: number }): Result<{ methPct: number; tableData: TableData }> {
  const mr = input?.methReads ?? 62;
  const tot = input?.totalReads ?? 100;
  if (![mr, tot].every(Number.isFinite) || mr < 0 || tot <= 0 || mr > tot) {
    return { ok: false, error: "Require 0 <= methReads <= totalReads and totalReads > 0." };
  }
  const methPct = (mr / tot) * 100;
  return finiteOk({ ok: true, methPct, tableData: { columns: ["SMF Methylation", "Value"], rows: [["GpC/CpG Meth %", `${methPct.toFixed(2)}%`]] } });
}

export function computeSmfCooccQc(input: { cooccPct?: number }): Result<{ cooccPct: number; status: string; tableData: TableData }> {
  const c = input?.cooccPct ?? 35;
  if (!Number.isFinite(c) || c < 0 || c > 100) return { ok: false, error: "Co-occupancy % must be finite in [0, 100]." };
  const status = c >= 10 ? "PASS (>=10% co-occupancy signal)" : "CHECK (<10% low signal)";
  return finiteOk({ ok: true, cooccPct: c, status, tableData: { columns: ["SMF Co-Occupancy QC", "Value"], rows: [["Co-Occupancy %", `${c.toFixed(1)}%`], ["Status", status]] } });
}
