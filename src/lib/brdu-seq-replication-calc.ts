// BrdU Repli-seq replication timing calculator (Roadmap D4-288).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRepliseqElRatio(input: { earlyReads: number; lateReads: number }): Result<{ log2El: number; timingCall: string; tableData: TableData }> {
  const { earlyReads, lateReads } = input ?? {};
  if (![earlyReads, lateReads].every(Number.isFinite) || earlyReads <= 0 || lateReads <= 0) return { ok: false, error: "Early and late read counts must be > 0." };
  const log2El = Math.log2(earlyReads / lateReads);
  const timingCall = log2El > 0.5 ? "Early" : log2El < -0.5 ? "Late" : "Mid / Transition";
  const tableData: TableData = { columns: ["Repli-seq E/L Timing", "Value"], rows: [["log2(Early / Late)", log2El.toFixed(3)], ["Call", timingCall]] };
  return finiteOk({ ok: true, log2El, timingCall, tableData });
}

export function computeRepliseqPulseLabel(input: { cultureMl: number; targetUm: number; stockMm: number }): Result<{ brduVolumeUl: number; tableData: TableData }> {
  const { cultureMl, targetUm, stockMm } = input ?? {};
  if (![cultureMl, targetUm, stockMm].every(Number.isFinite) || cultureMl <= 0 || targetUm <= 0 || stockMm <= 0) return { ok: false, error: "All pulse-labeling inputs must be > 0." };
  // targetUm * cultureMl (nmol) / stockMm (nmol/uL) = uL stock.
  const brduVolumeUl = (targetUm * cultureMl) / stockMm;
  const tableData: TableData = { columns: ["BrdU Pulse Labeling", "Value"], rows: [["BrdU Stock Volume", `${brduVolumeUl.toFixed(2)} µL`]] };
  return finiteOk({ ok: true, brduVolumeUl, tableData });
}

export function computeRepliseqSphaseFractions(input: { cellsPerFraction: number; nFractions: number; sortRecovery?: number }): Result<{ totalInputCells: number; tableData: TableData }> {
  const cells = input?.cellsPerFraction; const nFrac = input?.nFractions; const rec = input?.sortRecovery ?? 0.7;
  if (![cells, nFrac, rec].every(Number.isFinite) || cells <= 0 || !Number.isInteger(nFrac) || nFrac < 2 || rec <= 0 || rec > 1) {
    return { ok: false, error: "Require cells > 0, integer nFractions >= 2, and recovery in (0, 1]." };
  }
  const totalInputCells = (cells * nFrac) / rec;
  const tableData: TableData = { columns: ["S-phase FACS Budget", "Value"], rows: [["Total Cells Needed", `${Math.ceil(totalInputCells).toLocaleString()}`], ["Fractions / Recovery", `${nFrac} / ${(rec * 100).toFixed(0)}%`]] };
  return finiteOk({ ok: true, totalInputCells, tableData });
}
