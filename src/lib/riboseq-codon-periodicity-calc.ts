// Ribo-seq ribosome profiling QC & TE calculator (Roadmap D4-274).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RiboseqFrameResult {
  totalReads: number;
  frame0Pct: number;
  dominantFrame: 0 | 1 | 2;
  dominantPct: number;
  qcStatus: "Pass (>=60%)" | "Borderline (45-60%)" | "Fail (<45%)";
  tableData: TableData;
}

export function computeRiboseqFramePeriodicity(input: {
  frame0: number;
  frame1: number;
  frame2: number;
}): Result<RiboseqFrameResult> {
  const { frame0, frame1, frame2 } = input ?? {};
  if (![frame0, frame1, frame2].every(Number.isFinite) || frame0 < 0 || frame1 < 0 || frame2 < 0 || ![frame0, frame1, frame2].every(Number.isInteger)) {
    return { ok: false, error: "Frame counts must be finite values >= 0." };
  }
  const totalReads = frame0 + frame1 + frame2;
  if (totalReads <= 0) {
    return { ok: false, error: "Total frame reads must be > 0." };
  }
  const arr: [number, 0 | 1 | 2][] = [[frame0, 0], [frame1, 1], [frame2, 2]];
  arr.sort((a, b) => b[0] - a[0]);
  const dominantFrame = arr[0][1];
  const dominantPct = (arr[0][0] / totalReads) * 100;
  const frame0Pct = (frame0 / totalReads) * 100;
  const qcStatus: RiboseqFrameResult["qcStatus"] =
    dominantPct >= 60 ? "Pass (>=60%)" : dominantPct >= 45 ? "Borderline (45-60%)" : "Fail (<45%)";

  const tableData: TableData = {
    columns: ["Ribo-seq Periodicity Metric", "Value"],
    rows: [
      ["Total P-site Reads", String(Math.round(totalReads))],
      ["Frame 0 Share", `${frame0Pct.toFixed(1)}%`],
      ["Dominant Frame / QC", `Frame ${dominantFrame} (${dominantPct.toFixed(1)}%) · ${qcStatus}`],
    ],
  };
  return finiteOk({ ok: true, totalReads, frame0Pct, dominantFrame, dominantPct, qcStatus, tableData });
}

export interface RiboseqPsiteCoverageResult {
  readsPerKb: number;
  readsPerCodon: number;
  tableData: TableData;
}

export function computeRiboseqPsiteCoverage(input: {
  mappedReads: number;
  cdsLengthKb: number;
}): Result<RiboseqPsiteCoverageResult> {
  const { mappedReads, cdsLengthKb } = input ?? {};
  if (![mappedReads, cdsLengthKb].every(Number.isFinite) || mappedReads < 0 || !Number.isInteger(mappedReads) || cdsLengthKb <= 0) {
    return { ok: false, error: "Require mappedReads >= 0 and cdsLengthKb > 0." };
  }
  const readsPerKb = mappedReads / cdsLengthKb;
  const codons = (cdsLengthKb * 1000) / 3;
  const readsPerCodon = mappedReads / codons;

  const tableData: TableData = {
    columns: ["Ribo-seq Coverage Metric", "Value"],
    rows: [
      ["RPF Density", `${readsPerKb.toFixed(1)} reads/kb`],
      ["Mean Reads per Codon", readsPerCodon.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, readsPerKb, readsPerCodon, tableData });
}

export interface RiboseqTeResult {
  teRatio: number;
  log2Te: number;
  tableData: TableData;
}

export function computeRiboseqTeRatio(input: {
  rpfRpkm: number;
  rnaRpkm: number;
}): Result<RiboseqTeResult> {
  const { rpfRpkm, rnaRpkm } = input ?? {};
  if (![rpfRpkm, rnaRpkm].every(Number.isFinite) || rpfRpkm <= 0 || rnaRpkm <= 0) {
    return { ok: false, error: "RPF RPKM and RNA-seq RPKM must be finite and > 0." };
  }
  const teRatio = rpfRpkm / rnaRpkm;
  const log2Te = Math.log2(teRatio);

  const tableData: TableData = {
    columns: ["Translation Efficiency", "Value"],
    rows: [
      ["TE (RPF / RNA)", teRatio.toFixed(3)],
      ["log2(TE)", log2Te.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, teRatio, log2Te, tableData });
}
