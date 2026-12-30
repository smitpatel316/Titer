// MERFISH / seqFISH multiplexed imaging panel planner (Roadmap D4-272).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function nChooseK(n: number, k: number): number {
  let num = 1;
  for (let i = 1; i <= k; i++) {
    num = (num * (n - k + i)) / i;
  }
  return Math.round(num);
}

export interface MerfishCodebookResult {
  rawWords: number;
  mhd4Bound: number;
  utilizationPct: number;
  bitsPerGene: number;
  tableData: TableData;
}

export function computeMerfishCodebook(input: {
  nBits: number;
  hammingWeight?: number;
  targetGenes: number;
}): Result<MerfishCodebookResult> {
  const nBits = input?.nBits;
  const hw = input?.hammingWeight ?? 4;
  const targetGenes = input?.targetGenes;
  if (![nBits, hw, targetGenes].every(Number.isFinite)) {
    return { ok: false, error: "Codebook inputs must be finite." };
  }
  if (!Number.isInteger(nBits) || nBits < 8 || nBits > 32) {
    return { ok: false, error: "Bit length nBits must be an integer from 8 to 32." };
  }
  if (!Number.isInteger(hw) || hw < 2 || hw > Math.min(8, nBits - 2)) {
    return { ok: false, error: "Hamming weight must be an integer in [2, min(8, nBits-2)]." };
  }
  if (!Number.isInteger(targetGenes) || targetGenes < 1) {
    return { ok: false, error: "Target genes must be a positive integer." };
  }
  const rawWords = nChooseK(nBits, hw);
  // Conservative MHD4 pairwise sphere-packing upper bound (constant-weight Johnson style).
  const denom = 1 + (hw * (nBits - hw)) / 2;
  const mhd4Bound = Math.max(1, Math.floor(rawWords / denom));
  const utilizationPct = (targetGenes / mhd4Bound) * 100;
  const bitsPerGene = nBits / targetGenes;

  const tableData: TableData = {
    columns: ["MERFISH Codebook Metric", "Value"],
    rows: [
      ["Bits / Hamming Weight", `${nBits} / ${hw}`],
      ["Raw C(n, w) Words", String(rawWords)],
      ["MHD4 Capacity Bound", String(mhd4Bound)],
      ["Target Genes / Utilization", `${targetGenes} (${utilizationPct.toFixed(1)}%)`],
    ],
  };
  return finiteOk({ ok: true, rawWords, mhd4Bound, utilizationPct, bitsPerGene, tableData });
}

export interface MerfishImagingResult {
  totalFrames: number;
  totalMinutes: number;
  totalHours: number;
  fovsPerHour: number;
  tableData: TableData;
}

export function computeMerfishImaging(input: {
  nRounds: number;
  nChannels: number;
  nFovs: number;
  nZPlanes: number;
  secPerPlane: number;
}): Result<MerfishImagingResult> {
  const { nRounds, nChannels, nFovs, nZPlanes, secPerPlane } = input ?? {};
  if (![nRounds, nChannels, nFovs, nZPlanes, secPerPlane].every(Number.isFinite)) {
    return { ok: false, error: "Imaging parameters must be finite." };
  }
  if (
    !Number.isInteger(nRounds) || nRounds < 1 ||
    !Number.isInteger(nChannels) || nChannels < 1 ||
    !Number.isInteger(nFovs) || nFovs < 1 ||
    !Number.isInteger(nZPlanes) || nZPlanes < 1 ||
    secPerPlane <= 0
  ) {
    return { ok: false, error: "Counts must be positive integers and secPerPlane > 0." };
  }
  const totalFrames = nRounds * nChannels * nFovs * nZPlanes;
  const totalMinutes = (totalFrames * secPerPlane) / 60;
  const totalHours = totalMinutes / 60;
  const fovsPerHour = nFovs / totalHours;

  const tableData: TableData = {
    columns: ["MERFISH Imaging Metric", "Value"],
    rows: [
      ["Total Frames", String(totalFrames)],
      ["Acquisition Time", `${totalMinutes.toFixed(1)} min (${totalHours.toFixed(2)} hr)`],
      ["Throughput", `${fovsPerHour.toFixed(1)} FOV/hr`],
    ],
  };
  return finiteOk({ ok: true, totalFrames, totalMinutes, totalHours, fovsPerHour, tableData });
}

export interface MerfishStorageResult {
  rawGib: number;
  gzipGib: number;
  tableData: TableData;
}

export function computeMerfishStorage(input: {
  totalFrames: number;
  widthPx: number;
  heightPx: number;
  bytesPerPx?: number;
}): Result<MerfishStorageResult> {
  const totalFrames = input?.totalFrames;
  const widthPx = input?.widthPx;
  const heightPx = input?.heightPx;
  const bytesPerPx = input?.bytesPerPx ?? 2;
  if (![totalFrames, widthPx, heightPx, bytesPerPx].every(Number.isFinite)) {
    return { ok: false, error: "Storage inputs must be finite." };
  }
  if (
    totalFrames < 1 || widthPx < 1 || heightPx < 1 ||
    !Number.isInteger(totalFrames) || !Number.isInteger(widthPx) || !Number.isInteger(heightPx) ||
    ![1, 2, 4].includes(bytesPerPx)
  ) {
    return { ok: false, error: "Dimensions must be >= 1 and bytesPerPx must be 1, 2, or 4." };
  }
  const rawGib = (totalFrames * widthPx * heightPx * bytesPerPx) / (1024 ** 3);
  const gzipGib = rawGib * 0.6;

  const tableData: TableData = {
    columns: ["MERFISH Storage Metric", "Value"],
    rows: [
      ["Raw Dataset Size", `${rawGib.toFixed(2)} GiB`],
      ["Estimated Compressed (0.6x)", `${gzipGib.toFixed(2)} GiB`],
    ],
  };
  return finiteOk({ ok: true, rawGib, gzipGib, tableData });
}
