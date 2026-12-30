// ac4C-seq NaCNBH3 reduction mix, C>T rate & delta QC (Roadmap D4-326).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAc4cRedMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; nacnbh3Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const nacnbh3Ul = f * 10;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, nacnbh3Ul, tableData: { columns: ["ac4C-seq Reduction Mix", "Volume (µL)"], rows: [["NaCNBH3 (1 M)", nacnbh3Ul.toFixed(1)], ["HCl (1 M)", (f * 10).toFixed(1)], ["RNA + Water", (f * 80).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeAc4cCtRate(input: { ctReads?: number; totalReads?: number }): Result<{ ctPct: number; tableData: TableData }> {
  const ct = input?.ctReads ?? 36;
  const tot = input?.totalReads ?? 200;
  if (![ct, tot].every(Number.isFinite) || ct < 0 || tot <= 0 || ct > tot) {
    return { ok: false, error: "Require 0 <= ctReads <= totalReads and totalReads > 0." };
  }
  const ctPct = (ct / tot) * 100;
  return finiteOk({ ok: true, ctPct, tableData: { columns: ["ac4C-seq C>T Rate", "Value"], rows: [["Misincorporation %", `${ctPct.toFixed(2)}%`]] } });
}

export function computeAc4cDeltaQc(input: { treatedPct?: number; mockPct?: number }): Result<{ deltaPct: number; status: string; tableData: TableData }> {
  const tr = input?.treatedPct ?? 18;
  const mk = input?.mockPct ?? 2;
  if (![tr, mk].every(Number.isFinite) || tr < 0 || tr > 100 || mk < 0 || mk > 100) {
    return { ok: false, error: "Percentages must be finite in [0, 100]." };
  }
  const deltaPct = tr - mk;
  const status = deltaPct >= 5 ? "CALL (>=5% delta)" : "NO CALL (<5% delta)";
  return finiteOk({ ok: true, deltaPct, status, tableData: { columns: ["ac4C-seq Delta QC", "Value"], rows: [["Treated - Mock", `${deltaPct.toFixed(2)}%`], ["Status", status]] } });
}
