// m1A-seq Dimroth rearrangement, RT mismatch/arrest & AlkB delta QC (Roadmap D4-330).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeM1aDimrothMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; trisUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const trisUl = f * 10;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, trisUl, tableData: { columns: ["m1A Dimroth Buffer", "Volume (µL)"], rows: [["0.1 M Tris-HCl (pH 9.0)", trisUl.toFixed(1)], ["RNA + Water", (f * 40).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeM1aRtMismatch(input: { mismatchReads?: number; arrestReads?: number; depth?: number }): Result<{ signalPct: number; tableData: TableData }> {
  const mm = input?.mismatchReads ?? 30;
  const ar = input?.arrestReads ?? 10;
  const dep = input?.depth ?? 200;
  if (![mm, ar, dep].every(Number.isFinite) || mm < 0 || ar < 0 || dep <= 0 || mm + ar > dep) {
    return { ok: false, error: "Require mm >= 0, ar >= 0, mm+ar <= depth, and depth > 0." };
  }
  const signalPct = ((mm + ar) / dep) * 100;
  return finiteOk({ ok: true, signalPct, tableData: { columns: ["m1A RT Signal", "Value"], rows: [["Mismatch + Arrest %", `${signalPct.toFixed(2)}%`]] } });
}

export function computeM1aAlkbDelta(input: { untreatedPct?: number; alkbPct?: number }): Result<{ deltaPct: number; status: string; tableData: TableData }> {
  const un = input?.untreatedPct ?? 24;
  const ak = input?.alkbPct ?? 4;
  if (![un, ak].every(Number.isFinite) || un < 0 || un > 100 || ak < 0 || ak > 100) {
    return { ok: false, error: "Percentages must be finite in [0, 100]." };
  }
  const deltaPct = un - ak;
  const status = deltaPct >= 10 ? "CALL (>=10% AlkB drop)" : "NO CALL (<10% drop)";
  return finiteOk({ ok: true, deltaPct, status, tableData: { columns: ["m1A AlkB Delta QC", "Value"], rows: [["Untreated - AlkB", `${deltaPct.toFixed(2)}%`], ["Status", status]] } });
}
