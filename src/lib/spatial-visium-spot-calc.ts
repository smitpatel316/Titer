// Spatial transcriptomics (Visium/spot) planning calculator (Roadmap D4-268).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface VisiumCoverageResult {
  estimatedSpots: number;
  capturePct: number;
  tableData: TableData;
}

export function computeVisiumSpotCoverage(input: {
  tissueAreaMm2: number;
  captureAreaMm2?: number;
  totalSpots?: number;
}): Result<VisiumCoverageResult> {
  const tissueAreaMm2 = input?.tissueAreaMm2;
  const captureAreaMm2 = input?.captureAreaMm2 ?? 42.25;
  const totalSpots = input?.totalSpots ?? 4992;
  if (
    !Number.isFinite(tissueAreaMm2) || tissueAreaMm2 <= 0 ||
    !Number.isFinite(captureAreaMm2) || captureAreaMm2 <= 0 ||
    !Number.isFinite(totalSpots) || totalSpots <= 0 || !Number.isInteger(totalSpots)
  ) {
    return { ok: false, error: "Require tissue area, capture area, and total spots > 0." };
  }
  const capturePct = Math.min(100, (tissueAreaMm2 / captureAreaMm2) * 100);
  const estimatedSpots = Math.min(totalSpots, Math.round((totalSpots * tissueAreaMm2) / captureAreaMm2));
  const tableData: TableData = {
    columns: ["Visium Spot Coverage", "Value"],
    rows: [
      ["Tissue Area Fraction", `${capturePct.toFixed(1)}%`],
      ["Estimated Spots Covered", String(estimatedSpots)],
    ],
  };
  return finiteOk({ ok: true, estimatedSpots, capturePct, tableData });
}

export interface VisiumReadResult {
  totalReadsM: number;
  tableData: TableData;
}

export function computeVisiumReadBudget(input: {
  spotsUnderTissue: number;
  readsPerSpot?: number;
}): Result<VisiumReadResult> {
  const spotsUnderTissue = input?.spotsUnderTissue;
  const readsPerSpot = input?.readsPerSpot ?? 50000;
  if (!Number.isFinite(spotsUnderTissue) || spotsUnderTissue <= 0 || !Number.isInteger(spotsUnderTissue) || !Number.isFinite(readsPerSpot) || readsPerSpot <= 0) {
    return { ok: false, error: "Require spots under tissue and reads per spot > 0." };
  }
  const totalReadsM = (spotsUnderTissue * readsPerSpot) / 1e6;
  const tableData: TableData = {
    columns: ["Spatial Sequencing Budget", "Value"],
    rows: [
      ["Spots × Reads/Spot", `${spotsUnderTissue} × ${readsPerSpot.toLocaleString()}`],
      ["Total Reads Required", `${totalReadsM.toFixed(1)} M`],
    ],
  };
  return finiteOk({ ok: true, totalReadsM, tableData });
}

export interface VisiumAreaResult {
  areaMm2: number;
  pctOfCapture: number;
  tableData: TableData;
}

export function computeVisiumTissueArea(input: {
  tissueWidthMm: number;
  tissueHeightMm: number;
  captureAreaMm2?: number;
}): Result<VisiumAreaResult> {
  const tissueWidthMm = input?.tissueWidthMm;
  const tissueHeightMm = input?.tissueHeightMm;
  const captureAreaMm2 = input?.captureAreaMm2 ?? 42.25;
  if (
    !Number.isFinite(tissueWidthMm) || tissueWidthMm <= 0 ||
    !Number.isFinite(tissueHeightMm) || tissueHeightMm <= 0 ||
    !Number.isFinite(captureAreaMm2) || captureAreaMm2 <= 0
  ) {
    return { ok: false, error: "Require width, height, and capture area > 0." };
  }
  const areaMm2 = tissueWidthMm * tissueHeightMm;
  const pctOfCapture = (areaMm2 / captureAreaMm2) * 100;
  const tableData: TableData = {
    columns: ["Capture Window Fit", "Value"],
    rows: [
      ["Section Footprint", `${areaMm2.toFixed(2)} mm²`],
      ["% of Capture Window", `${pctOfCapture.toFixed(1)}%`],
    ],
  };
  return finiteOk({ ok: true, areaMm2, pctOfCapture, tableData });
}
