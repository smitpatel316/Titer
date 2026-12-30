// NOMe-seq M.CviPI GpC methyltransferase mix & methylation QC (Roadmap D4-322).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeNomeMcvipiMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; enzymeUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const enzymeUl = f * 50;
  const totalUl = f * 300;
  return finiteOk({ ok: true, totalUl, enzymeUl, tableData: { columns: ["NOMe-seq M.CviPI Mix", "Volume (µL)"], rows: [["10× GpC Buffer", (f * 30).toFixed(1)], ["SAM (32 mM)", (f * 1.5).toFixed(1)], ["M.CviPI (4 U/µL)", enzymeUl.toFixed(1)], ["Sucrose Buffer + Water", (f * 218.5).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeNomeBsConv(input: { unconvC?: number; totalC?: number }): Result<{ conversionPct: number; status: string; tableData: TableData }> {
  const unc = input?.unconvC ?? 15;
  const tot = input?.totalC ?? 1000;
  if (![unc, tot].every(Number.isFinite) || unc < 0 || tot <= 0 || unc > tot) {
    return { ok: false, error: "Require 0 <= unconvC <= totalC and totalC > 0." };
  }
  const conversionPct = (1 - unc / tot) * 100;
  const status = conversionPct >= 98 ? "PASS (>=98%)" : "CHECK (<98%)";
  return finiteOk({ ok: true, conversionPct, status, tableData: { columns: ["NOMe-seq Bisulfite QC", "Value"], rows: [["Conversion %", `${conversionPct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeNomeGchWcg(input: { gchPct?: number; wcgPct?: number }): Result<{ ratio: number; tableData: TableData }> {
  const g = input?.gchPct ?? 45;
  const w = input?.wcgPct ?? 75;
  if (![g, w].every(Number.isFinite) || g < 0 || g > 100 || w <= 0 || w > 100) {
    return { ok: false, error: "Require 0 <= GCH <= 100 and 0 < WCG <= 100." };
  }
  const ratio = g / w;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["NOMe-seq Context Ratio", "Value"], rows: [["GCH / WCG Ratio", ratio.toFixed(3)]] } });
}
