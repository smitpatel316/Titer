// Lentivirus Transduction MOI, Poisson Single-Copy VCN & Puromycin Split (Roadmap D4-148).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LentiVolumeResult {
  tuNeeded: number;
  virusVolUl: number;
  tableData: TableData;
}

export function computeLentiVolumeMoi(input: { cellCount: number; targetMoi: number; titerTuPerMl: number }): Result<LentiVolumeResult> {
  const { cellCount, targetMoi, titerTuPerMl } = input ?? {};
  if ([cellCount, targetMoi, titerTuPerMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Cell count, MOI, and titer must be positive." };
  }
  const tuNeeded = cellCount * targetMoi;
  const virusVolUl = (tuNeeded / titerTuPerMl) * 1000;
  const tableData: TableData = {
    columns: ["Lentivirus Transduction", "Value"],
    rows: [
      ["Infectious units needed (TU)", tuNeeded.toExponential(2)],
      ["Lentivirus stock volume", `${virusVolUl.toFixed(1)} µL`],
    ],
  };
  return { ok: true, tuNeeded, virusVolUl, tableData };
}

export interface PoissonVcnResult {
  transducedPct: number;
  singleCopyPct: number;
  multiCopyPct: number;
  tableData: TableData;
}

export function computePoissonVcnSingle(input: { moi: number }): Result<PoissonVcnResult> {
  const moi = input?.moi;
  if (!Number.isFinite(moi) || moi < 0 || moi > 50) {
    return { ok: false, error: "MOI must be in [0, 50]." };
  }
  const p0 = Math.exp(-moi);
  const p1 = moi * p0;
  const transducedPct = (1 - p0) * 100;
  const singleCopyPct = p1 * 100;
  const multiCopyPct = Math.max(0, 1 - p0 - p1) * 100;
  const tableData: TableData = {
    columns: ["Poisson Copy-Number Distribution", "Value"],
    rows: [
      ["Uninfected (0 copies)", `${(p0 * 100).toFixed(1)}%`],
      ["Single copy (1 integration)", `${singleCopyPct.toFixed(1)}%`],
      ["Multiple copies (>= 2)", `${multiCopyPct.toFixed(1)}%`],
      ["Total transduced", `${transducedPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, transducedPct, singleCopyPct, multiCopyPct, tableData };
}

export interface PuromycinSplitResult {
  stockVolUl: number;
  mediaVolMl: number;
  tableData: TableData;
}

export function computePuromycinKillSplit(input: {
  targetConcUgMl: number;
  mediaVolMl: number;
  stockConcMgMl?: number;
}): Result<PuromycinSplitResult> {
  const { targetConcUgMl, mediaVolMl } = input ?? {};
  const stockMgMl = input?.stockConcMgMl ?? 10;
  if ([targetConcUgMl, mediaVolMl, stockMgMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All puromycin selection inputs must be positive." };
  }
  // 1 mg/mL = 1000 ug/mL
  const stockVolUl = ((targetConcUgMl * mediaVolMl) / (stockMgMl * 1000)) * 1000;
  const tableData: TableData = {
    columns: ["Puromycin Selection Prep", "Value"],
    rows: [
      ["Final concentration", `${targetConcUgMl.toFixed(2)} µg/mL`],
      [`${stockMgMl} mg/mL stock volume`, `${stockVolUl.toFixed(2)} µL`],
    ],
  };
  return { ok: true, stockVolUl, mediaVolMl, tableData };
}