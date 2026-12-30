// Long-read Nanopore/PacBio N50, coverage & library pooling calculator (Roadmap D4-260).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LongReadN50Result {
  totalBases: number;
  readCount: number;
  n50Bp: number;
  l50Count: number;
  n90Bp: number;
  tableData: TableData;
}

export function computeLongReadN50Summary(input: {
  lengthsBp: number[];
}): Result<LongReadN50Result> {
  const lengths = input?.lengthsBp;
  if (!Array.isArray(lengths) || lengths.length === 0 || lengths.some((v) => !Number.isFinite(v) || v <= 0 || !Number.isInteger(v))) {
    // Sweep195: fractional bp lengths accepted; Batch 155 engine
    // also lacked finiteOk (totalBases Infinity returned ok:true).
    return { ok: false, error: "Provide at least 1 positive whole-number read length (bp)." };
  }
  const sorted = [...lengths].sort((a, b) => b - a);
  const totalBases = sorted.reduce((s, v) => s + v, 0);
  const half = totalBases * 0.5;
  const ninety = totalBases * 0.9;
  let cum = 0;
  let n50Bp = sorted[sorted.length - 1];
  let l50Count = sorted.length;
  let n90Bp = sorted[sorted.length - 1];
  let found50 = false;
  for (let i = 0; i < sorted.length; i++) {
    cum += sorted[i];
    if (!found50 && cum >= half) {
      n50Bp = sorted[i];
      l50Count = i + 1;
      found50 = true;
    }
    if (cum >= ninety) {
      n90Bp = sorted[i];
      break;
    }
  }
  const tableData: TableData = {
    columns: ["Long-Read Length QC", "Value"],
    rows: [
      ["Reads / Total Bases", `${sorted.length} / ${totalBases.toLocaleString()} bp`],
      ["N50 / L50", `${n50Bp.toLocaleString()} bp / ${l50Count} reads`],
      ["N90", `${n90Bp.toLocaleString()} bp`],
    ],
  };
  return finiteOk({ ok: true, totalBases, readCount: sorted.length, n50Bp, l50Count, n90Bp, tableData });
}

export interface LongReadCovResult {
  coverageX: number;
  requiredGb: number;
  tableData: TableData;
}

export function computeLongReadCoverage(input: {
  yieldGb: number;
  genomeSizeMb: number;
  targetCovX?: number;
}): Result<LongReadCovResult> {
  const yieldGb = input?.yieldGb;
  const genomeSizeMb = input?.genomeSizeMb;
  const targetCovX = input?.targetCovX ?? 30;
  if (
    !Number.isFinite(yieldGb) || yieldGb <= 0 ||
    !Number.isFinite(genomeSizeMb) || genomeSizeMb <= 0 ||
    !Number.isFinite(targetCovX) || targetCovX <= 0
  ) {
    return { ok: false, error: "Require yield Gb, genome size Mb, and target coverage > 0." };
  }
  const coverageX = (yieldGb * 1000) / genomeSizeMb;
  const requiredGb = (genomeSizeMb * targetCovX) / 1000;
  const tableData: TableData = {
    columns: ["Flowcell Coverage Planner", "Value"],
    rows: [
      ["Estimated Coverage", `${coverageX.toFixed(1)}×`],
      [`Yield for ${targetCovX}×`, `${requiredGb.toFixed(2)} Gb`],
    ],
  };
  return finiteOk({ ok: true, coverageX, requiredGb, tableData });
}

export interface LongReadPoolResult {
  molarityNm: number;
  volUlForFmol: number;
  tableData: TableData;
}

export function computeLongReadLibraryPool(input: {
  concNgUl: number;
  n50Bp: number;
  targetFmol?: number;
}): Result<LongReadPoolResult> {
  const concNgUl = input?.concNgUl;
  const n50Bp = input?.n50Bp;
  const targetFmol = input?.targetFmol ?? 50;
  if (
    !Number.isFinite(concNgUl) || concNgUl <= 0 ||
    !Number.isFinite(n50Bp) || n50Bp <= 0 ||
    !Number.isFinite(targetFmol) || targetFmol <= 0
  ) {
    return { ok: false, error: "Require concentration, N50 bp, and target fmol > 0." };
  }
  const molarityNm = (concNgUl * 1e6) / (660 * n50Bp);
  const volUlForFmol = targetFmol / molarityNm;
  const tableData: TableData = {
    columns: ["Long-Read Library Pool", "Value"],
    rows: [
      ["Estimated Molarity", `${molarityNm.toFixed(2)} nM`],
      [`Volume for ${targetFmol} fmol`, `${volUlForFmol.toFixed(2)} µL`],
    ],
  };
  return finiteOk({ ok: true, molarityNm, volUlForFmol, tableData });
}
