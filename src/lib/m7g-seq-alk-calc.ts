// m7G-seq NaBH4 reduction, aniline cleavage & delta QC (Roadmap D4-332).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeM7gRedMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; nabh4Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const nabh4Ul = f * 10;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, nabh4Ul, tableData: { columns: ["m7G-seq Reduction Mix", "Volume (µL)"], rows: [["NaBH4 (0.2 M)", nabh4Ul.toFixed(1)], ["Tris-HCl (pH 7.5)", (f * 10).toFixed(1)], ["Aniline/RNA + Water", (f * 30).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeM7gCleavageRate(input: { cleavedReads?: number; totalReads?: number }): Result<{ cleavagePct: number; tableData: TableData }> {
  const cl = input?.cleavedReads ?? 45;
  const tot = input?.totalReads ?? 200;
  if (![cl, tot].every(Number.isFinite) || cl < 0 || tot <= 0 || cl > tot) {
    return { ok: false, error: "Require 0 <= cleavedReads <= totalReads and totalReads > 0." };
  }
  const cleavagePct = (cl / tot) * 100;
  return finiteOk({ ok: true, cleavagePct, tableData: { columns: ["m7G Cleavage Rate", "Value"], rows: [["Cleavage %", `${cleavagePct.toFixed(2)}%`]] } });
}

export function computeM7gDeltaQc(input: { treatedPct?: number; mockPct?: number }): Result<{ deltaPct: number; status: string; tableData: TableData }> {
  const tr = input?.treatedPct ?? 22.5;
  const mk = input?.mockPct ?? 2.5;
  if (![tr, mk].every(Number.isFinite) || tr < 0 || tr > 100 || mk < 0 || mk > 100) {
    return { ok: false, error: "Percentages must be finite in [0, 100]." };
  }
  const deltaPct = tr - mk;
  const status = deltaPct >= 10 ? "CALL (>=10% delta)" : "NO CALL (<10% delta)";
  return finiteOk({ ok: true, deltaPct, status, tableData: { columns: ["m7G Delta QC", "Value"], rows: [["Treated - Mock", `${deltaPct.toFixed(2)}%`], ["Status", status]] } });
}
