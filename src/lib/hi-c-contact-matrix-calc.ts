// Hi-C chromatin contact matrix planning & cis/trans QC (Roadmap D4-266).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface HicBinsResult {
  binCount: number;
  upperPairs: number;
  tableData: TableData;
}

export function computeHicMatrixBins(input: {
  genomeMb: number;
  binKb: number;
}): Result<HicBinsResult> {
  const { genomeMb, binKb } = input ?? {};
  if (!Number.isFinite(genomeMb) || genomeMb <= 0 || !Number.isFinite(binKb) || binKb <= 0) {
    return { ok: false, error: "Require genome size (Mb) and bin size (kb) strictly > 0." };
  }
  const binCount = Math.ceil((genomeMb * 1000) / binKb);
  const upperPairs = (binCount * (binCount + 1)) / 2;
  const tableData: TableData = {
    columns: ["Hi-C Contact Matrix Dimensions", "Value"],
    rows: [
      ["Total Bins", binCount.toLocaleString()],
      ["Upper-Triangular Bin Pairs", upperPairs.toExponential(2)],
    ],
  };
  return finiteOk({ ok: true, binCount, upperPairs, tableData });
}

export interface HicDepthResult {
  avgPairsPerBinPair: number;
  requiredPairsM: number;
  tableData: TableData;
}

export function computeHicReadDepth(input: {
  validPairsM: number;
  binPairsM: number;
  targetPerBinPair?: number;
}): Result<HicDepthResult> {
  const validPairsM = input?.validPairsM;
  const binPairsM = input?.binPairsM;
  const targetPerBinPair = input?.targetPerBinPair ?? 10;
  if (
    !Number.isFinite(validPairsM) || validPairsM <= 0 ||
    !Number.isFinite(binPairsM) || binPairsM <= 0 ||
    !Number.isFinite(targetPerBinPair) || targetPerBinPair <= 0
  ) {
    return { ok: false, error: "Require valid pairs, bin pairs, and target strictly > 0." };
  }
  const avgPairsPerBinPair = validPairsM / binPairsM;
  const requiredPairsM = binPairsM * targetPerBinPair;
  const tableData: TableData = {
    columns: ["Hi-C Depth Planner", "Value"],
    rows: [
      ["Mean Pairs / Bin-Pair", avgPairsPerBinPair.toPrecision(4)],
      [`Valid Pairs for ${targetPerBinPair}×`, `${requiredPairsM.toFixed(0)}M`],
    ],
  };
  return finiteOk({ ok: true, avgPairsPerBinPair, requiredPairsM, tableData });
}

export interface HicCisTransResult {
  cisPct: number;
  cisTransRatio: number;
  passQc: boolean;
  tableData: TableData;
}

export function computeHicCisTransQc(input: {
  cisReads: number;
  transReads: number;
}): Result<HicCisTransResult> {
  const { cisReads, transReads } = input ?? {};
  if (!Number.isInteger(cisReads) || cisReads < 0 || !Number.isInteger(transReads) || transReads <= 0) {
    return { ok: false, error: "Require integer cis reads >= 0 and trans reads > 0." };
  }
  // Ratio form: cis + trans overflows for two huge counts, reporting
  // cisPct = 0 (LOW) for an even split.
  const cisPct = (1 / (1 + transReads / cisReads)) * 100;
  const cisTransRatio = cisReads / transReads;
  const passQc = cisPct >= 60;
  const tableData: TableData = {
    columns: ["Hi-C Cis / Trans QC", "Value"],
    rows: [
      ["Cis Fraction (%)", `${cisPct.toFixed(1)}% (${passQc ? "PASS ≥60%" : "LOW"})`],
      ["Cis / Trans Ratio", cisTransRatio.toFixed(2)],
    ],
  };
  return finiteOk({ ok: true, cisPct, cisTransRatio, passQc, tableData });
}
